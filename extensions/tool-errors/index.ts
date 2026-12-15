import type { ExtensionAPI, ToolResultEvent } from "@earendil-works/pi-coding-agent";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, writeSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIRECTORY = fileURLToPath(new URL("../../.cache/errors", import.meta.url));
type Scope = "tool" | "provider";

function classify(content: ToolResultEvent["content"]) {
  // Only the category and an optional numeric status leave this function.
  // Shell output can contain secrets and can be larger than the log itself.
  const text = content.flatMap((block) => block.type === "text"
    ? [block.text.slice(0, 256), block.text.slice(-128)] : []).join("\n");
  const exit = /(?:^|\n)Command exited with code (-?\d{1,5})(?:\n|$)/.exec(text);
  if (exit) return { kind: "command_exit", exitCode: Number(exit[1]) };
  if (/^(?:Permission Gate|Hygiene|Token Economy|Loop Guard|Anchor Guard|Locate-first)\b/i.test(text)) return { kind: "gate_rejection" };
  if (/^(?:Command timed out|Timeout\b)/i.test(text)) return { kind: "timeout" };
  if (/^(?:Operation aborted|Command aborted)\b/i.test(text)) return { kind: "aborted" };
  if (/^\w+: native [^\n]*\b(?:outcome unknown|unknown outcome)\b/i.test(text)) return { kind: "unknown_outcome" };
  if (/^\w+: native [^\n]*\bunavailable\b/i.test(text)) return { kind: "native_unavailable" };
  if (/^Could not find (?:the exact text|edits\[)/.test(text)) return { kind: "edit_anchor_missing" };
  if (/^Found \d+ occurrences\b/.test(text)) return { kind: "edit_anchor_duplicate" };
  if (/^ENOENT\b/.test(text)) return { kind: "path_missing" };
  if (/^(?:piread: (?:hits|offset\/limit|path)\b|Validation failed\b)/i.test(text)) return { kind: "invalid_arguments" };
  return { kind: "other" };
}

export function registerToolErrors(pi: ExtensionAPI, directory = DIRECTORY) {
  const dir = resolve(directory);
  const cache = dirname(dir);
  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | constants.O_NOFOLLOW | constants.O_NONBLOCK;
  const warned = new Set<Scope>();

  function append(scope: Scope, fields: () => { kind: string; tool?: string; exitCode?: number }) {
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
      return { tool, ...classify(Array.isArray(content) ? content : []) };
    });
  });

  // Failed assistant attempts are observable even if a later retry succeeds.
  pi.on("message_end", ({ message }) => {
    if (message.role === "assistant" && message.stopReason === "error") {
      append("provider", () => ({ kind: "model_response_error" }));
    }
  });
}

export default function (pi: ExtensionAPI) { registerToolErrors(pi); }
