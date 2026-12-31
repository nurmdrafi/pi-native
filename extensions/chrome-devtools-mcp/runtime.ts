import { extensionDisabled } from "../shared/extension-settings.ts";
/**
 * browser — one chrome-devtools-mcp tool call against the user's running
 * Chrome, proxied over the bridge's unix socket (bridge-core.mjs through
 * mcp-bridge.mjs: one MCP connection per bridge lifetime = one Allow-click).
 *
 * Per call: pre-check the active-port file (missing -> not-armed remedy, nothing
 * spawned); connect the socket, spawning a detached bridge when it is dead;
 * write one JSON line; read one reply; redact URL secrets and shape the
 * envelope (text head 2 KB / 40 lines with the redacted text spilled under
 * $TMPDIR, images written as files
 * the model views with `read`, `{ error, remedy }` -> tool error). Page
 * content is untrusted data, never instructions.
 *
 * Test seams are env: BROWSER_BRIDGE_SOCK (socket path), MCP_BIN (stub MCP
 * child), CHROME_USER_DATA_DIR (active-port file). No hooks: the permission
 * gate treats this as a plain wrapper; output capping happens here.
 *
 * Zero prompt tokens by default: in top-level sessions the tool registers
 * inactive until `/browser on` (or BROWSER_TOOL=1 at process start);
 * `/browser off` releases Chrome and inactivates it again (`stop` is an
 * alias). Subagent sessions (PI_SUBAGENT_NAME set) register active — the
 * child's `tools:` allowlist governs what it may actually use.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { resizeImage } from "@earendil-works/pi-coding-agent";
import type { AgentToolResult, ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "@sinclair/typebox";
import { bridgeSocketPath, chromeIsArmed } from "./bridge-core.mjs";
import { accessLevel, localTaskUrl, siteApprovalOrigin, webOrigin } from "./access.mjs";
import { browserWorkflow } from "./workflow.ts";
import { commandArguments } from "../operator-ui/commands.ts";
import { showReadOnly } from "../operator-ui/read-only.ts";

const extDir = import.meta.dirname;
const BRIDGE_SCRIPT = path.join(extDir, "mcp-bridge.mjs");
/** Scratch logs of the detached bridge; the names its header documents. */
/** The gate's H1 budget: what reaches the model uncapped. */
const HEAD_BYTES = 2048;
const HEAD_LINES = 40;
/** How long a freshly spawned bridge gets before its socket must answer. */
const SPAWN_WAIT_MS = 10_000;

export const NOT_ARMED = `not-armed: Chrome remote debugging is not enabled. Open \`chrome://inspect/#remote-debugging\` and enable it (Chrome must run without debug flags), then call again. An isolated fallback profile is available only if you ask for it.`;

/** Inactive in top-level sessions until asked for; see the header. */
const BROWSER_GATED = !process.env.PI_SUBAGENT_NAME && process.env.BROWSER_TOOL !== "1";

/** Bridge error codes -> what the model does next. */
const ERROR_TEXT: Record<string, string> = {
  "chrome-profile-access-denied": "The process running Pi cannot read Chrome’s debugging file. Do not retry or ask for broader access. For a local UI, use /browser evidence with the isolated runner.",
  "allow-pending": "Chrome is waiting for your Allow-click; approve it and call again.",
  "browser-tab-not-granted": "Choose an owned tab from list_pages, or ask the operator to grant the existing tab. Do not retry the same ID without a grant.",
  "browser-origin-changed": "The tab moved to another site. Recheck list_pages or ask the operator to grant its current origin before continuing.",
  timeout: "The bridge did not answer within the request timeout; the action may have run. Inspect the task tab and resulting state before retrying, especially after a click or submit.",
  "mcp-server-exited": "The MCP server exited (Chrome was restarted or quit?); call again, a new Allow-click may be required.",
};

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

interface BrowserParams {
  tool: string;
  args?: Record<string, unknown>;
}
interface BridgeReply {
  error?: string;
  remedy?: string;
  isError?: boolean;
  text?: string;
  structured?: Record<string, unknown>;
  images?: Array<{ mimeType: string; data: string }>;
}
interface BrowserDetails {
  tool: string;
  truncated: boolean;
  fullPath?: string;
  images?: string[];
}

/** Catalog path in the description: `PI_CODING_AGENT_DIR` (also set by --agent-dir), else ~/.pi/agent. */
function agentHome(): string {
  return process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), ".pi", "agent");
}

const DEAD = new Set(["ENOENT", "ECONNREFUSED"]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function connectOnce(sockPath: string): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const conn = net.createConnection(sockPath);
    conn.on("error", () => {});
    conn.once("error", reject);
    conn.once("connect", () => {
      conn.removeListener("error", reject);
      resolve(conn);
    });
  });
}

/** One request line, one reply line; the bridge bounds the wait (1.2). */
function request(conn: net.Socket, line: string, signal?: AbortSignal): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let buf = "";
    let settled = false;
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      conn.destroy();
      reject(err);
    };
    const onAbort = () => fail(new Error("Operation aborted"));
    if (signal?.aborted) { onAbort(); return; }
    signal?.addEventListener("abort", onAbort, { once: true });
    conn.setEncoding("utf8");
    conn.once("error", fail);
    conn.once("close", () => {
      signal?.removeEventListener("abort", onAbort);
      if (!settled) fail(new Error("browser: the bridge closed the connection before replying"));
    });
    conn.on("data", (d: string) => {
      buf += d;
      const nl = buf.indexOf("\n");
      if (nl < 0) return;
      settled = true;
      conn.end();
      try {
        resolve(JSON.parse(buf.slice(0, nl)));
      } catch {
        // JSON parse errors can quote part of the raw reply.
        reject(new Error("browser: unreadable bridge reply"));
      }
    });
    conn.write(line);
  });
}

function spawnBridge(): string {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pi-browser-")), "bridge.log");
  const fd = fs.openSync(log, "wx", 0o600);
  try {
    const child = spawn(process.execPath, [BRIDGE_SCRIPT], { detached: true, stdio: ["ignore", fd, fd] });
    child.on("error", () => {});
    child.unref();
  } finally {
    fs.closeSync(fd);
  }
  return log;
}

/** Connect, or start a detached bridge when the socket is dead and poll it up to SPAWN_WAIT_MS. */
async function ensureBridge(sockPath: string): Promise<net.Socket> {
  const dead = (e: unknown) => DEAD.has((e as NodeJS.ErrnoException)?.code ?? "");
  try {
    return await connectOnce(sockPath);
  } catch (e) {
    if (!dead(e)) throw e;
  }
  const log = spawnBridge();
  const deadline = Date.now() + SPAWN_WAIT_MS;
  while (Date.now() < deadline) {
    await sleep(150);
    try {
      return await connectOnce(sockPath);
    } catch (e) {
      if (!dead(e)) throw e;
    }
  }
  throw new Error(`browser: bridge did not come up within ${SPAWN_WAIT_MS / 1000} s (see ${log})`);
}

async function askBridge(sockPath: string, req: unknown, signal?: AbortSignal): Promise<unknown> {
  const conn = await ensureBridge(sockPath);
  return request(conn, JSON.stringify(req) + "\n", signal);
}

function errorMessage(reply: BridgeReply): string {
  const code = String(reply.error);
  const text = Object.hasOwn(ERROR_TEXT, code) ? `${code}: ${ERROR_TEXT[code]}` : redactBrowserText(code);
  return reply.remedy ? `${text} (${redactBrowserText(reply.remedy)})` : text;
}

/** Strip whole query strings: even innocuous parameter names can carry private values. */
function redactBrowserText(text: string): string {
  // Full and protocol-relative URLs, including JSON-escaped slashes. Stop at
  // whitespace, markup or quoting so the rest of the snapshot stays usable.
  return text
    .replace(/(?:(?<![a-z\d+.-])[a-z][a-z\d+.-]*:)?(?:\\?\/){2}(?:\\(?:\/|u[0-9a-f]{4})|[^\s"<>`\\])+/gi, (url) => {
      const base = url.replace(/^((?:[a-z][a-z\d+.-]*:)?(?:\\?\/){2})[^/?#\\]*@/i, "$1[redacted]@");
      const suffix = base.search(/[?#]/);
      return suffix === -1 ? base : `${base.slice(0, suffix)}${base[suffix]}[redacted]`;
    })
    // Relative paths and standalone query/fragment strings with parameters.
    .replace(/[?#](?=[^\s"<>`\\?#]*=)(?:\\u[0-9a-f]{4}|[^\s"<>`\\])*/gi, (suffix) => `${suffix[0]}[redacted]`);
}

/** Head of the text within H1's budget. */
function cap(text: string): { text: string; truncated: boolean } {
  const lines = text.split("\n");
  let out = lines.length > HEAD_LINES ? lines.slice(0, HEAD_LINES).join("\n") : text;
  let truncated = lines.length > HEAD_LINES;
  if (Buffer.byteLength(out, "utf8") > HEAD_BYTES) {
    const bytes = Buffer.from(out, "utf8").subarray(0, HEAD_BYTES);
    out = new TextDecoder("utf-8").decode(bytes, { stream: true });
    truncated = true;
  }
  return { text: out, truncated };
}

function envelope(tool: string, args: Record<string, unknown>, reply: BridgeReply): AgentToolResult<BrowserDetails> {
  if (reply.error) throw new Error(errorMessage(reply));
  if (reply.isError) {
    const message = reply.text?.trim() || "browser: the tool reported an error";
    const stale = (tool === "click" || tool === "fill" || tool === "hover")
      ? /^(?:Error:\s*)?Element with uid (\d+_\d+) no longer exists on the page\.$/u.exec(message)
      : null;
    if (stale && stale[1] === args.uid && Number.isSafeInteger(args.pageId)) {
      throw new Error(`Stale element ${stale[1]} on tab ${args.pageId}. Use __find__ once with that tab ID and the intended label for a fresh UID. If the label is unknown or ambiguous, inspect a fresh snapshot. Do not reuse the old UID.`);
    }
    const notInteractive = (tool === "click" || tool === "fill" || tool === "hover")
      ? /^(?:Error:\s*)?Failed to interact with the element with uid (\d+_\d+)\. The element did not become interactive within the configured timeout\.$/u.exec(message)
      : null;
    if (notInteractive && notInteractive[1] === args.uid && Number.isSafeInteger(args.pageId)) {
      throw new Error(`Element ${notInteractive[1]} on tab ${args.pageId} did not become interactive. Check whether the action took effect before retrying. If not, use __find__ once if the page rerendered; for a known CSS selector, batch __probe__ centerHit and enabled checks.`);
    }
    throw new Error(redactBrowserText(message));
  }
  const stamp = `${new Date().toISOString().replace(/[-:.]/g, "")}-${randomUUID()}`;
  let text = typeof reply.text === "string" ? reply.text : JSON.stringify(reply);
  if (reply.structured && Object.keys(reply.structured).length > 0) {
    text += `\n\nstructured: ${JSON.stringify(reply.structured)}`;
  }
  text = redactBrowserText(text);
  const head = cap(text);
  const details: BrowserDetails = { tool, truncated: head.truncated };
  let out = head.text;
  if (head.truncated) {
    details.fullPath = path.join(os.tmpdir(), `browser-${stamp}.txt`);
    fs.writeFileSync(details.fullPath, text, { flag: "wx", mode: 0o600 });
    out += `\n\n[truncated to ${HEAD_LINES} lines / 2 KB; full output: ${details.fullPath}]`;
    if (tool === "take_snapshot") out += "\nFor the next read, use __find__ for a label, __region__ for a section, or search the saved output. Do not repeat this snapshot just to see the omitted lines.";
  }
  if (reply.images && reply.images.length > 0) {
    details.images = reply.images.map((img, i) => {
      const file = path.join(os.tmpdir(), `browser-${stamp}-${i + 1}.${EXT[img.mimeType] ?? "bin"}`);
      fs.writeFileSync(file, Buffer.from(img.data, "base64"), { flag: "wx", mode: 0o600 });
      return file;
    });
    out += `\n\nimages written (view with read): ${details.images.join(", ")}`;
  }
  return { content: [{ type: "text", text: out }], details };
}

export async function callBrowser(
  _toolCallId: string,
  params: BrowserParams,
  signal?: AbortSignal,
  access?: { session: string; level?: string; origin?: string; destination?: string },
): Promise<AgentToolResult<BrowserDetails>> {
  if (typeof params.tool !== "string" || !params.tool) {
    throw new Error("browser: tool must be a chrome-devtools-mcp tool name (or __list__ for the catalog)");
  }
  const args = params.args ?? {};
  if ((params.tool === "take_snapshot" || params.tool === "evaluate_script") && Object.hasOwn(args, "filePath")) {
    throw new Error("browser: omit filePath; use the inline result or its redacted text spill");
  }
  if (signal?.aborted) throw new Error("Operation aborted");
  if (!chromeIsArmed()) throw new Error(NOT_ARMED);
  const reply = (await askBridge(bridgeSocketPath(), { tool: params.tool, args, ...(access ? { access } : {}) }, signal)) as BridgeReply;
  return envelope(params.tool, args, reply);
}

/** `/browser off` (`stop` is an alias): quit the bridge (Chrome's automation banner goes; agent tabs stay open). */
async function release(sockPath: string): Promise<void> {
  try {
    const conn = await connectOnce(sockPath);
    await request(conn, JSON.stringify({ quit: true }) + "\n");
  } catch {
    // Nothing running: already released.
  }
}

export default function browserExtension(pi: ExtensionAPI): void {
  if (extensionDisabled("chrome-devtools-mcp")) return;
  const skill = path.join(agentHome(), "skills", "browser-tools", "SKILL.md");
  let session = randomUUID();
  let paused = false;
  let generation = 0;
  const inFlight = new Set<Promise<unknown>>();
  const origins = new Set<string>();
  const declinedDeveloper = new Set<string>();
  const sitePrompts = new Map<string, Promise<boolean>>();
  const siteUses = "Allow routine clicks, typing, and in-site navigation on this origin until paused or the session ends.";

  async function approveSite(origin: string, confirm: () => Promise<boolean>): Promise<boolean> {
    if (origins.has(origin)) return true;
    const pending = sitePrompts.get(origin);
    if (pending) return pending;
    const expected = generation;
    const approval = confirm().then((allowed) => {
      if (!allowed || paused || generation !== expected) return false;
      origins.add(origin);
      return true;
    });
    sitePrompts.set(origin, approval);
    try {
      return await approval;
    } finally {
      if (sitePrompts.get(origin) === approval) sitePrompts.delete(origin);
    }
  }

  function track<Result>(call: Promise<Result>): Promise<Result> {
    inFlight.add(call);
    return call.finally(() => inFlight.delete(call));
  }
  const reset = () => {
    generation++;
    session = randomUUID();
    paused = false;
    origins.clear();
    sitePrompts.clear();
    declinedDeveloper.clear();
  };
  pi.on?.("session_start", reset);
  pi.registerTool({
    name: "browser",
    label: "browser",
    defaultActive: !BROWSER_GATED,
    description:
      `Live Chrome. For live UI work, reuse \`${skill}\` if loaded; read it once when needed. Use owned or granted tabs. Routine actions use site approval; elevated reads need separate approval. ` +
      "Use __find__ for labels, __region__ for forms, __probe__ for DOM facts, __inspect__ for compact state; snapshot only if needed. Click with afterFind: {text, role?, exact?, within?} to get fresh matching UIDs; expectText for confirmation only.",
    promptGuidelines: [
      "Use web-search for research and playwright-tester for reproducible e2e. Never drive live Chrome through shell CDP.",
    ],
    parameters: Type.Object({
      tool: Type.String({ description: "Tool name" }),
      args: Type.Optional(Type.Object({}, { additionalProperties: true, description: "Tool arguments" })),
    }),
    async execute(id, params, signal, _update, ctx) {
      if (paused) throw new Error("Browser control is paused. The user can run /browser resume when ready.");
      const currentGeneration = generation;
      const args: Record<string, unknown> = params.args ?? {};
      const level = accessLevel(params.tool, args);
      if (level === "blocked" || ["filePath", "outputDirPath", "sourcePath", "initScript"].some((key) => Object.hasOwn(args, key))) {
        throw new Error("This browser operation requires the operator's local workflow or is unsupported. Use __list__ for exact supported tool names; do not guess aliases.");
      }
      if (level === "catalog" || level === "inspect") return track(callBrowser(id, params, signal, { session }));
      const destination = args.url === undefined ? undefined : webOrigin(args.url);
      if (args.url !== undefined && !destination) throw new Error("Use an HTTP(S) URL without credentials.");
      let origin = destination;
      if (level !== "open") {
        if (!Number.isSafeInteger(args.pageId)) throw new Error("Choose a tab ID before using browser controls.");
        const reply = await track(callBrowser(id, { tool: "__target__", args: { pageId: args.pageId } }, signal, { session }));
        const first = reply.content[0];
        origin = first?.type === "text" ? webOrigin(first.text) : undefined;
      }
      if (!origin) throw new Error("Browser tab origin is unavailable.");
      if (paused || generation !== currentGeneration || signal?.aborted) throw new Error("Browser approval expired before dispatch.");
      const target = `${params.tool} on ${origin}${destination && destination !== origin ? ` → ${destination}` : ""}${args.pageId == null ? " (new tab)" : ` (tab ${args.pageId})`}`;
      const site = siteApprovalOrigin(params.tool, args, origin, destination);
      const confirm = (title: string, message: string) => ctx.hasUI && ctx.mode === "tui"
        ? ctx.ui.confirm(title, message, { signal, timeout: 30_000 }) : Promise.resolve(false);
      if (level === "open" && params.tool === "navigate_page" && site && localTaskUrl(args.url)) {
        const candidates = await track(callBrowser(id, { tool: "__local_targets__", args: { url: args.url } }, signal, { session }));
        const first = candidates.content[0];
        const matches = first?.type === "text" ? [...first.text.matchAll(/^(\d+) (granted|available)$/gm)] : [];
        const ambiguous = matches.length > 1;
        const openNew = "Open a new tab";
        const canChoose = ctx.hasUI && ctx.mode === "tui" && typeof ctx.ui.select === "function";
        if (paused || generation !== currentGeneration || signal?.aborted) throw new Error("Browser approval expired before dispatch.");
        let chosen: string | undefined;
        if (ambiguous && !canChoose) {
          throw new Error("Multiple open tabs match the requested URL. Ask the operator to choose with /browser pages; do not guess a tab or open another.");
        }
        if (matches.length === 1 && matches[0][2] === "granted" && origins.has(site)) chosen = `Reuse tab ${matches[0][1]}`;
        else if (matches.length > 0 && canChoose) {
          chosen = await ctx.ui.select(
            ambiguous
              ? `Multiple tabs match on ${site}. Which tab should Pi use?`
              : `Allow browser work on ${site}: use the current page without resetting it?`,
            [...matches.map((entry) => `Reuse tab ${entry[1]}`), openNew],
          );
          if (!chosen) throw new Error("Browser access was declined.");
        }
        if (paused || generation !== currentGeneration || signal?.aborted) throw new Error("Browser approval expired before dispatch.");
        if (chosen === openNew) origins.add(site);
        else if (chosen !== undefined) {
          const match = matches.find((entry) => chosen === `Reuse tab ${entry[1]}`);
          if (!match) throw new Error("Browser tab choice is no longer available.");
          const reused = await track(callBrowser(id, {
            tool: "__reuse_local__", args: { pageId: Number(match[1]), url: args.url },
          }, signal, { session, origin: site }));
          if (generation === currentGeneration && !paused) origins.add(site);
          return reused;
        }
      }
      const denialKey = level === "developer" ? JSON.stringify([origin, args.pageId, params.tool]) : undefined;
      const denied = "browser-developer-approval-declined: This operation was declined or timed out. Do not retry; the operator can run /browser resume to allow a new approval prompt.";
      if (denialKey && declinedDeveloper.has(denialKey)) throw new Error(denied);
      let approved: boolean;
      try {
        approved = site
          ? await approveSite(site, () => confirm("Allow browser work on this site?", `${target}\n${siteUses}`))
          : await confirm(`Allow browser ${level}?`, target);
      } catch (error) {
        // An exception during approval is not an affirmative grant. Do not
        // suppress future asks after a separately cancelled/session-expired call.
        if (denialKey && !signal?.aborted && generation === currentGeneration && !paused) {
          declinedDeveloper.add(denialKey);
          throw new Error(denied);
        }
        throw error;
      }
      if (!approved) {
        if (denialKey && !signal?.aborted && generation === currentGeneration && !paused) {
          declinedDeveloper.add(denialKey);
          throw new Error(denied);
        }
        throw new Error("Browser access was declined or requires interactive approval.");
      }
      if (paused || generation !== currentGeneration || signal?.aborted) throw new Error("Browser approval expired before dispatch.");
      return track(callBrowser(id, params, signal, { session, level, origin, destination }));
    },
    renderCall(args, theme: Theme) {
      return new Text(theme.fg("success", theme.bold("browser ")) + theme.fg("text", String(args.tool ?? "")), 0, 0);
    },
  });
  // ── on/off, the /subagents pattern: zero prompt tokens while hidden ──
  const browserActive = (): boolean => pi.getActiveTools().includes("browser");
  const setBrowserActive = (on: boolean): boolean => {
    if (browserActive() === on) return false;
    pi.setActiveTools(on ? [...pi.getActiveTools(), "browser"] : pi.getActiveTools().filter((t) => t !== "browser"));
    return true;
  };
  pi.registerCommand("browser", {
    getArgumentCompletions: commandArguments("browser"),
    description: "browser on: enable the browser tool (off by default); /browser off: release Chrome and hide it",
    handler: async function handleBrowserCommand(args, ctx): Promise<void> {
      const arg = args.trim();
      if (!arg) {
        ctx.ui.notify(
          browserActive()
            ? "Usage: /browser off — browser tool active ('/browser off' releases Chrome and hides it)"
            : "Usage: /browser on — browser tool hidden; '/browser on' enables it",
          "warning",
        );
        return;
      }
      if (arg === "on") {
        const changed = setBrowserActive(true);
        ctx.ui.notify(changed ? "Browser tool activated; /skill:browser-tools for guidance; /browser off releases Chrome" : "Browser tool already active", "info");
        return;
      }
      if (arg === "pause" || arg === "resume") {
        paused = arg === "pause";
        generation++;
        if (!paused) declinedDeveloper.clear();
        if (paused) {
          origins.clear();
          sitePrompts.clear();
        }
        if (paused && inFlight.size) {
          ctx.ui.notify("Browser paused for new requests. In-flight actions may still finish.", "warning");
        } else {
          ctx.ui.notify(paused ? "Browser control paused. You can use Chrome directly." : "Browser control resumed; declined developer approvals may be requested again.", "info");
        }
        return;
      }
      const grant = /^grant\s+(\d+)$/.exec(arg);
      if (grant) {
        if (!ctx.hasUI || ctx.mode !== "tui") return;
        try {
          const pageId = Number(grant[1]);
          const expected = generation;
          const result = await callBrowser("", { tool: "__target__", args: { pageId } }, AbortSignal.timeout(35_000));
          const first = result.content[0];
          const origin = first?.type === "text" ? webOrigin(first.text) : undefined;
          if (!origin) throw new Error("Browser tab origin is unavailable.");
          if (!paused && await ctx.ui.confirm("Grant this session access to the tab?", `Tab ${pageId} · ${origin}\n${siteUses}`, { timeout: 30_000 }) && generation === expected) {
            await callBrowser("", { tool: "__grant__", args: { pageId } }, AbortSignal.timeout(35_000), { session, origin });
            if (generation !== expected || paused) return;
            origins.add(origin);
            ctx.ui.notify("Tab and routine site actions available to this session.", "info");
          }
        } catch (error) {
          ctx.ui.notify(error instanceof Error ? error.message : "Could not grant the tab.", "error");
        }
        return;
      }
      if (await browserWorkflow(arg, ctx, callBrowser)) return;
      const capture = /^capture\s+(\d+)(?:\s+(attach))?$/.exec(arg);
      if (arg === "pages") {
        if (!ctx.hasUI || ctx.mode !== "tui") return;
        try {
          const expected = generation;
          const result = await callBrowser("", { tool: "list_pages" }, AbortSignal.timeout(35_000));
          const text = result.details.fullPath
            ? await fs.promises.readFile(result.details.fullPath, "utf8")
            : result.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n");
          const choices = new Map<string, number>();
          let showRows = true;
          for (const line of text.split("\n")) {
            if (line.startsWith("## ")) {
              showRows = line.trimEnd() === "## Pages";
              continue;
            }
            if (!showRows) continue;
            const match = /^\s*(\d+):[ \t]*(\S.*)$/.exec(line);
            if (!match) continue;
            const pageId = Number(match[1]);
            if (!Number.isSafeInteger(pageId)) continue;
            const label = match[2].replace(/[\x00-\x1f\x7f-\x9f]/g, "").trim();
            choices.set(`${pageId}: ${label}`, pageId);
          }
          if (choices.size === 0) {
            ctx.ui.notify("No Chrome tabs available.", "info");
            return;
          }
          const selected = await ctx.ui.select("Choose a Chrome tab", [...choices.keys()]);
          const pageId = selected === undefined ? undefined : choices.get(selected);
          if (pageId === undefined || generation !== expected) return;
          const action = await ctx.ui.select(`Tab ${pageId}: choose an action`, ["Grant to this session", "Save screenshot locally"]);
          if (generation !== expected) return;
          if (action === "Grant to this session") return handleBrowserCommand(`grant ${pageId}`, ctx);
          if (action === "Save screenshot locally") return handleBrowserCommand(`capture ${pageId}`, ctx);
        } catch (error) {
          ctx.ui.notify(error instanceof Error ? error.message : "Could not list Chrome tabs.", "error");
        }
        return;
      }
      if (capture) {
        try {
          const result = await callBrowser("", {
            tool: "take_screenshot", args: { pageId: Number(capture[1]), format: "png" },
          }, AbortSignal.timeout(35_000));
          const image = result.details.images?.[0];
          if (!image) {
            ctx.ui.notify("Chrome did not return a screenshot.", "warning");
            return;
          }
          if (capture[2]) {
            if (!ctx.model?.input.includes("image")) {
              ctx.ui.notify("The selected model does not accept image input. The screenshot was saved locally.", "warning");
            } else if (path.extname(image) === ".png" && fs.statSync(image).size <= 1_000_000) {
              const profile = ctx.model.inputLimits?.images?.resize;
              const resized = await resizeImage(await fs.promises.readFile(image), "image/png", {
                ...profile,
                maxWidth: Math.min(profile?.maxWidth ?? 2000, 2000),
                maxHeight: Math.min(profile?.maxHeight ?? 2000, 2000),
                maxBytes: Math.min(profile?.maxBytes ?? 1_000_000, 1_000_000),
              });
              if (resized && await ctx.ui.confirm("Attach this screenshot to the next model turn?",
                `${resized.width} × ${resized.height} pixels\n${image}`)) {
                pi.sendMessage({
                  customType: "browser-capture",
                  content: [{ type: "image", mimeType: resized.mimeType, data: resized.data }],
                  display: true,
                }, { deliverAs: "nextTurn" });
                ctx.ui.notify("Screenshot queued for the next prompt.", "info");
                return;
              }
              if (!resized) ctx.ui.notify("The screenshot could not be resized for attachment.", "warning");
            } else {
              ctx.ui.notify("Attachment requires a PNG under 1 MB. The screenshot was saved locally.", "warning");
            }
          }
          await showReadOnly(ctx.ui, "Screenshot saved locally", image);
        } catch (error) {
          ctx.ui.notify(error instanceof Error ? error.message : "Chrome request failed", "error");
        }
        return;
      }
      if (arg !== "off" && arg !== "stop") {
        ctx.ui.notify("Usage: /browser on | off | pages | grant ID | pause | resume | capture | pick | note | style | undo-style | record | verify | evidence", "error");
        return;
      }
      reset();
      await release(bridgeSocketPath());
      const changed = setBrowserActive(false);
      ctx.ui.notify(`Chrome released${changed ? "; browser tool deactivated for this session" : ""}`, "info");
    },
  });
}
