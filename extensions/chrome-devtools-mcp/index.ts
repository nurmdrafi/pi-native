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
import type { AgentToolResult, ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "@sinclair/typebox";
import { bridgeSocketPath, chromeIsArmed } from "./bridge-core.mjs";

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
  "allow-pending": "Chrome is waiting for your Allow-click; approve it and call again.",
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

function envelope(tool: string, reply: BridgeReply): AgentToolResult<BrowserDetails> {
  if (reply.error) throw new Error(errorMessage(reply));
  if (reply.isError) throw new Error(redactBrowserText(reply.text || "browser: the tool reported an error"));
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

async function execute(
  _toolCallId: string,
  params: BrowserParams,
  signal?: AbortSignal,
): Promise<AgentToolResult<BrowserDetails>> {
  if (typeof params.tool !== "string" || !params.tool) {
    throw new Error("browser: tool must be a chrome-devtools-mcp tool name (or __list__ for the catalog)");
  }
  const args = params.args ?? {};
  if ((params.tool === "take_snapshot" || params.tool === "evaluate_script") && Object.hasOwn(args, "filePath")) {
    throw new Error("browser: omit filePath; use the inline result or its redacted text spill");
  }
  if (!chromeIsArmed()) throw new Error(NOT_ARMED);
  const reply = (await askBridge(bridgeSocketPath(), { tool: params.tool, args }, signal)) as BridgeReply;
  return envelope(params.tool, reply);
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
  const skill = path.join(agentHome(), "skills", "browser-tools", "SKILL.md");
  const catalog = path.join(agentHome(), "skills", "browser-tools", "references", "tools.md");
  pi.registerTool({
    name: "browser",
    label: "browser",
    defaultActive: !BROWSER_GATED,
    description:
      `Call one chrome-devtools-mcp tool against the user's running Chrome (one Allow-click per session). ` +
      `Read \`${skill}\` before browser work; follow its task-specific references for UI verification. ` +
      `For compact owned-tab state use __inspect__ with args.pageId; other calls: \`${catalog}\`. ` +
      "Not for web research (web-search) or reproducible e2e specs (playwright-tester). " +
      "Default is a new tab; navigating or closing a tab the agent did not open requires `takeover: true`, " +
      "and only when the user asked for that tab. Actions happen in the user's real browser.",
    promptGuidelines: [
      "Use `browser` for live work in the user's running Chrome; web research goes to `web-search`, reproducible e2e specs to `playwright-tester`. Never drive Chrome through shell CDP probes or DevTools-endpoint curls.",
    ],
    parameters: Type.Object({
      tool: Type.String({ description: "MCP tool name, __inspect__ for compact page state, or __list__ for raw schemas" }),
      args: Type.Optional(Type.Object({}, { additionalProperties: true, description: "Arguments for the tool" })),
    }),
    execute,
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
    description: "browser on: enable the browser tool (off by default); /browser off: release Chrome and hide it",
    handler: async (args, ctx) => {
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
        ctx.ui.notify(changed ? "Browser tool activated for this session; /browser off releases Chrome" : "Browser tool already active", "info");
        return;
      }
      if (arg !== "off" && arg !== "stop") {
        ctx.ui.notify("usage: /browser on | off", "error");
        return;
      }
      await release(bridgeSocketPath());
      const changed = setBrowserActive(false);
      ctx.ui.notify(`Chrome released${changed ? "; browser tool deactivated for this session" : ""}`, "info");
    },
  });
}
