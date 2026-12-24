import { extensionDisabled } from "../shared/extension-settings.ts";
import type { ExtensionAPI, ToolResultEvent } from "@earendil-works/pi-coding-agent";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, writeSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isShellTool, shellStatusFromResult, structuredShellExit } from "./shell-outcome.ts";

const DIRECTORY = fileURLToPath(new URL("../../.cache/errors", import.meta.url));
type Scope = "tool" | "provider";

function classify(tool: string, content: ToolResultEvent["content"], structured: unknown, details: unknown) {
  // Only a fixed category and an optional numeric status leave this
  // function. Inspect bounded edges, not all command or browser output.
  const first = content.find((block) => block?.type === "text" && typeof block.text === "string" && block.text.length > 0);
  const head = first?.type === "text" ? first.text.slice(0, 256).trimStart() : "";
  const shell = isShellTool(tool);
  const structuredExit = shell ? structuredShellExit(structured) : undefined;
  if (structuredExit) return structuredExit;
  if (/^(?:Permission Gate|Hygiene|Token Economy|Loop Guard|Anchor Guard|Locate-first)\b/i.test(head)) return { kind: "gate_rejection" };
  const legacyStatus = shell ? shellStatusFromResult(content, details) : undefined;
  if (legacyStatus) return legacyStatus;
  if (tool === "browser") {
    if (/^not-armed:/i.test(head)) return { kind: "browser_not_armed" };
    if (/^chrome-profile-access-denied:/i.test(head)) return { kind: "browser_profile_access_denied" };
    if (/^allow-pending:/i.test(head)) return { kind: "browser_approval_pending" };
    if (/^(?:mcp-server-exited:|browser: bridge did not come up)/i.test(head)) return { kind: "browser_bridge_unavailable" };
    if (/^Browser (?:access was declined|approval expired|control is paused)\b/i.test(head)) return { kind: "gate_rejection" };
  }
  if (/^(?:Command timed out|Timeout\b)/i.test(head)) return { kind: "timeout" };
  if (/^(?:Operation aborted|Command aborted)\b/i.test(head)) return { kind: "aborted" };
  if (/^\w+: native [^\n]*\b(?:outcome unknown|unknown outcome)\b/i.test(head)) return { kind: "unknown_outcome" };
  if (/^\w+: native [^\n]*\bunavailable\b/i.test(head)) return { kind: "native_unavailable" };
  if (tool === "piedit" && /^Could not find (?:the exact text|edits\[)/.test(head)) {
    const tail = first?.type === "text" ? first.text.slice(-512) : "";
    const reason = tail.endsWith(" Merge these edits into one edit.") ? "dependent_batch"
      : /^Could not find edits\[/.test(head) ? "batch_anchor_missing" : "single_anchor_missing";
    return { kind: "edit_anchor_missing", reason };
  }
  if (tool === "piread" && /^piread: hits cannot combine with offset\/limit\./.test(head)) {
    return { kind: "invalid_arguments", reason: "mixed_read_modes" };
  }
  if (/^Found \d+ occurrences\b/.test(head)) return { kind: "edit_anchor_duplicate" };
  if (/^ENOENT\b/.test(head)) return { kind: "path_missing" };
  if (/^(?:piread: (?:hits|offset\/limit|path)\b|Validation failed\b)/i.test(head)) return { kind: "invalid_arguments" };
  return { kind: "other" };
}

export function registerToolErrors(pi: ExtensionAPI, directory = DIRECTORY) {
  const dir = resolve(directory);
  const cache = dirname(dir);
  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | constants.O_NOFOLLOW | constants.O_NONBLOCK;
  const warned = new Set<Scope>();

  function append(scope: Scope, fields: () => { kind: string; tool?: string; exitCode?: number; reason?: string }) {
    try {
      mkdirSync(cache, { recursive: true, mode: 0o700 });
      if (!lstatSync(cache).isDirectory()) throw new Error("unsafe cache directory");
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const directoryStat = lstatSync(dir);
      if (!directoryStat.isDirectory() || (directoryStat.mode & 0o077) !== 0) throw new Error("unsafe ledger directory");
      const record = Buffer.from(JSON.stringify({ ts: new Date().toISOString(), ...fields() }) + "\n");
      const fd = openSync(join(dir, `${scope}.ndjson`), flags, 0o600);
      try {
        const stat = fstatSync(fd);
        if (!stat.isFile() || (stat.mode & 0o077) !== 0) throw new Error("unsafe error log");
        if (writeSync(fd, record) !== record.length) throw new Error("short ledger write");
      } finally {
        closeSync(fd);
      }
    } catch {
      if (!warned.has(scope)) {
        warned.add(scope);
        try { process.stderr.write(`tool-errors: local ${scope} ledger unavailable\n`); } catch { /* diagnostic only */ }
      }
    }
  }

  // Finalized calls include validation errors and gate blocks that never execute.
  pi.on("tool_execution_end", (event) => {
    if (!event.isError) return;
    append("tool", () => {
      const tool = /^[a-zA-Z0-9_.:-]{1,80}$/.test(event.toolName) ? event.toolName : "unknown";
      const content = event.result?.content;
      return { tool, ...classify(tool, Array.isArray(content) ? content : [], event.result?.structuredContent, event.result?.details) };
    });
  });

  // Failed assistant attempts are observable even if a later retry succeeds.
  pi.on("message_end", ({ message }) => {
    if (message.role === "assistant" && message.stopReason === "error") {
      append("provider", () => ({ kind: "model_response_error" }));
    }
  });
}

export default function (pi: ExtensionAPI) { if (!extensionDisabled("tool-errors")) registerToolErrors(pi); }
