import { extensionDisabled } from "../shared/extension-settings.ts";
/**
 * superbash — native shell tool registered as its own tool.
 *
 * Registers a distinct tool named `superbash` alongside the built-in `bash`.
 * Parameters are copied verbatim from `createBashToolDefinition` so the
 * schema matches; name/label/description/promptGuidelines are superbash-specific
 * and steer the model to superbash for shell work. permission-gate treats
 * `superbash` calls as bash-kind (H1 output cap, R10 re-run guard, destructive
 * analysis, mutation tracking), so gate protection is retained.
 *
 * Dispatch once over id-matched NDJSON to a lazy `bin/superbash --serve` worker.
 * A lost reply is not permission to run the command again.
 *
 * The session-sensitive parts live here: the full spawn environment (PI_* keys
 * and the managed PATH) is rebuilt per call and sent with each request, the
 * daemon reports the child pid plus throttled partial output (stream:true) so
 * live output can be rendered, and an AbortSignal kills the whole process group
 * mid-run.
 *
 * Registers unconditionally: no env switch turns it off. A user who prefers
 * pi's built-in bash simply does not load this extension (or flips the
 * permission-gate P2 rule off).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";

import { homedir, tmpdir } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createBashToolDefinition,
  getDocsPath,
  getExamplesPath,
  getReadmePath,
  type ExtensionAPI,
  type Theme,
  type ThemeColor,
} from "@earendil-works/pi-coding-agent";
import { Container, stripTerminalSequences, Text, TruncatedText } from "@earendil-works/pi-tui";
import { Type } from "@sinclair/typebox";
import { randomUUID } from "node:crypto";
import { BASH_CAP_BYTES, BASH_CAP_LINES } from "../permission-gate/bounds.gen.ts";
import { shellRecoveryLine } from "../permission-gate/rules/shell-recovery.ts";
import { registerOnDemandExtensions } from "../shared/on-demand-extensions.ts";
import { isSessionRequest } from "../shared/session-request.ts";
import { scopeCue, scopedTestRequest, scopedJavaScriptTests, scopeTestReceipt, SCOPE_PLAN_GUIDANCE } from "./scope-cue.ts";
import { decimalParsingRequest, DECIMAL_GUIDANCE } from "./decimal-cue.ts";
import { maskedNodeTestReceipt } from "./test-receipt.ts";

class DaemonError extends Error {
  constructor(reason: string, submitted: boolean) {
    super(submitted
      ? `superbash: outcome unknown (${reason}). Check command effects before retrying.`
      : `superbash: native daemon unavailable (${reason}) — rebuild via scripts/setup.sh`);
  }
}

/** Wraps an error that must reach the caller unchanged (built-in parity for the
 * spawn/timeout failure shapes), distinguishing it from a transport failure
 * that becomes a thrown native-unavailable error. */
class ParityError extends Error {
  readonly cause: Error;
  constructor(cause: Error) {
    super(cause.message);
    this.name = "ParityError";
    this.cause = cause;
  }
}

const extDir = dirname(fileURLToPath(import.meta.url));

/**
 * Announce this native tool's backing extension to the subagents extension.
 *
 * Subagent spawns run with `--no-extensions` + a `--tools` allowlist plus one
 * `-e <path>` per tool-backing extension (extensions/subagents/index.ts,
 * `applySandboxToParts`). Built-in pi tool names (`read`/`bash`/`edit`) resolve
 * to no extension, so an agent definition listing only those gets the *built-in*
 * implementation and never the native pipeline. Registering here (the documented
 * `registerToolExtension` hook) lets `getToolExtensionPath` resolve this tool's
 * name, so agent definitions that list it receive `-e` for this file.
 *
 * The hook is absent when the subagents extension is not loaded, and it throws
 * when a name shadows a built-in or spawning tool — both are non-fatal here,
 * since the native tool still works in top-level sessions.
 */
function announceNativeTool(name: string, extensionPath: string): void {
  const registry = (
    globalThis as {
      __pi_interactive_subagents?: { registerToolExtension?: (n: string, p: string) => void };
    }
  ).__pi_interactive_subagents;
  try {
    registry?.registerToolExtension?.(name, extensionPath);
  } catch {
    // Contract violations are the subagents extension's to report; a failure
    // here must not break this tool's own registration.
  }
}

/** Machine-local build output (scripts/setup.sh), no absolute user paths. */
const SUPERBASH_BIN_PATH = resolve(extDir, "../../bin/superbash");

/** Binary path; `SUPERBASH_BIN` overrides (parity tests / non-standard installs). */
const superbashBin = (): string => process.env.SUPERBASH_BIN || SUPERBASH_BIN_PATH;

/** Display only. Keep arbitrary project paths and executable arguments intact. */
function compactRecoveryPaths(command: string): string {
  return command.replace(/\/[^\s"'`|;<>()[\]{}]*\/superbash-(?:recovery|native)-\d+-\d+\.log(?=$|[\s"'`|;<>()[\]{}])/g, (path) => {
    const dir = dirname(path);
    const temporary = dir === tmpdir().replace(/\/$/, "") || dir === "/tmp" || dir === "/private/tmp" ||
      /^\/(?:private\/)?var\/folders\/[^/]+\/[^/]+\/T$/.test(dir);
    return temporary ? "…/" + basename(path) : path;
  });
}

const DIFF_MARKER = /^(?:diff --git |@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@|--- [^\n]+\n\+\+\+ )/m;
const FAILURE_LINE = /^(?:\d+:\s*)?(?:(?:FAIL|ERROR)(?=[\s:\[]|$)|(?:Test Files|Tests)\s+[1-9]\d*\s+failed\b)/i;
const WARNING_LINE = /^(?:\d+:\s*)?WARN(?:ING)?(?=[\s:\[]|$)/i;

function outputTone(line: string, hasDiff: boolean): ThemeColor | undefined {
  if (hasDiff) {
    if (/^(?:diff --git |@@ |--- |\+\+\+ )/.test(line)) return "accent";
    if (line.startsWith("+")) return "toolDiffAdded";
    if (line.startsWith("-")) return "toolDiffRemoved";
  }
  if (FAILURE_LINE.test(line)) return "error";
  if (WARNING_LINE.test(line)) return "warning";
}

// Recolor only what Pi's native shell renderer displays, after it sanitizes,
// wraps and collapses output. Never replay ANSI from the subprocess.
class ShellResultView extends Container {
  hasDiff = false;
  theme: Theme;

  constructor(theme: Theme) {
    super();
    this.theme = theme;
  }

  override render(width: number): readonly string[] {
    return super.render(width).map(line => {
      const plain = stripTerminalSequences(line);
      const tone = outputTone(plain, this.hasDiff);
      if (!tone) return line;
      const text = plain.trimEnd();
      return this.theme.fg(tone, text) + plain.slice(text.length);
    });
  }
}

/** The built-in's MAX_TIMEOUT_MS / 1000. */
const MAX_TIMEOUT_SECONDS = 2_147_483_647 / 1000;

/** Session env keys the built-in deletes, then re-sets from ctx. */
const CONTEXT_ENV_KEYS = [
  "PI_SESSION_ID",
  "PI_SESSION_FILE",
  "PI_PROVIDER",
  "PI_MODEL",
  "PI_REASONING_LEVEL",
] as const;

/** The built-in's getBinDir() — ~/.pi/agent/bin, with the env override. */
function agentBinDir(): string {
  const agentDir = process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent");
  return join(agentDir, "bin");
}

/** The bits of the SDK tool context the spawn environment depends on. */
type ExecContext = {
  cwd?: string;
  sessionManager?: {
    getSessionId(): string;
    getSessionFile(): string | undefined;
  };
  model?: { provider: string; id: string };
  thinkingLevel?: string;
};

/** Port of the built-in's resolveTimeoutMs: validate before spawning. */
function resolveTimeout(timeout: number | undefined): void {
  if (timeout === undefined) return;
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new Error("Invalid timeout: must be a finite number of seconds");
  }
  if (timeout * 1000 > 2_147_483_647) {
    throw new Error("Invalid timeout: maximum is " + MAX_TIMEOUT_SECONDS + " seconds");
  }
}

/**
 * Port of the built-in's resolveSpawnContext + getShellEnv: a full copy of the
 * parent environment with the PI_* session keys removed (then re-set from ctx)
 * and the managed bin dir prepended to PATH. Sent with every request so the
 * daemon — whose own environment is frozen at startup — runs commands exactly
 * as the in-process built-in would.
 */
export function buildEnv(ctx: ExecContext | undefined): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  for (const key of CONTEXT_ENV_KEYS) delete env[key];
  const sessionId = ctx?.sessionManager?.getSessionId();
  if (sessionId) env.PI_SESSION_ID = sessionId;
  const sessionFile = ctx?.sessionManager?.getSessionFile();
  if (sessionFile) env.PI_SESSION_FILE = sessionFile;
  if (ctx?.model) {
    env.PI_PROVIDER = ctx.model.provider;
    env.PI_MODEL = ctx.model.id;
  }
  if (ctx?.thinkingLevel) env.PI_REASONING_LEVEL = ctx.thinkingLevel;
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "PATH";
  const binDir = agentBinDir();
  const entries = (env[pathKey] ?? "").split(delimiter).filter(Boolean);
  if (!entries.includes(binDir)) {
    env[pathKey] = [binDir, ...entries].join(delimiter);
  }
  // BASH_ENV (nvm bootstrap) for non-interactive daemon shells: default to
  // the repo's scripts/env.sh when unset so node resolves without per-command
  // `nvm use` prefixes; an explicit value always wins, absent file = no-op.
  if (env.BASH_ENV === undefined && existsSync(join(extDir, "..", "..", "scripts", "env.sh")))
    env.BASH_ENV = join(extDir, "..", "..", "scripts", "env.sh");
  return env;
}

/** superbash's stdout contract (crate docs, `rust-tools/superbash`). */
type superbashEnvelope = {
  ok: boolean;
  text?: string;
  truncated?: boolean;
  /** Rust serializes this camelCase, matching the built-in's details field. */
  fullOutputPath?: string;
  exit_code?: number;
  wall_time_seconds?: number;
  structured_output?: string;
  structured_truncated?: boolean;
  truncation?: unknown;
  compression?: { strategy?: string; omittedChars?: number };
  token_estimate?: number;
  error?: { kind: string; message: string };
};

/** A streamed partial line emitted for a stream:true request. */
type superbashPartial = {
  id?: number;
  partial?: boolean;
  started?: boolean;
  pid?: number;
  text?: string;
  truncation?: unknown;
  fullOutputPath?: string;
};

type BashParams = { command: string; timeout?: number; waitMs?: number; action?: "run" | "status" | "cancel" };

type BackgroundJob = {
  controller: AbortController;
  readonly command: string;
  readonly startedAt: number;
  endedAt?: number;
  state: "running" | "finished" | "cancelled" | "failed";
  done: Promise<void>;
  result?: BashResult;
  latest?: BashResult;
  lastPreview?: string;
  waiters: Set<() => void>;
};

const MAX_RUNNING_JOBS = 8;
const MAX_RETAINED_JOBS = 32;

function validateWait(wait: number | undefined): void {
  if (wait !== undefined && (!Number.isInteger(wait) || wait < 0 || wait > 30_000))
    throw new Error("superbash: waitMs must be an integer from 0 to 30000");
}

const JOB_START_HINT = ". Use action=status or cancel with command set to this job ID.";
const JOB_WAIT_HINT = ". No new output; if waiting, use status with waitMs=10000-30000.";

function jobResult(id: string, job: BackgroundJob, initial = false): BashResult {
  const state = job.state === "running" && job.controller.signal.aborted ? "cancelling" : job.state;
  const header = `Job ${id}: ${state}`;
  // Status is a bounded snapshot. Keep the final bytes and avoid splitting UTF-8.
  const preview = job.latest?.content[0]?.text;
  let tail = "";
  if (!job.result && preview) {
    const bytes = Buffer.from(preview.split("\n").slice(-16).join("\n"));
    let start = Math.max(0, bytes.length - 1200);
    while (start < bytes.length && (bytes[start] & 0xc0) === 0x80) start++;
    const snapshot = bytes.subarray(start).toString("utf8");
    if (snapshot !== job.lastPreview) {
      tail = "\n" + snapshot;
      job.lastPreview = snapshot;
    }
  }
  return job.result
    ? { ...job.result, content: [{ type: "text", text: header + "\n" + job.result.content[0].text }] }
    : { content: [{ type: "text", text: header + (initial ? JOB_START_HINT : state === "running" && !tail ? JOB_WAIT_HINT : "") + tail }] };
}

/** Structural result shape — the only contract superbash rebuilds. */
type BashResult = {
  content: { type: "text"; text: string }[];
  details?: unknown;
  structuredContent?: unknown;
  isError?: boolean;
};

/** Schema/prompt source: the built-in bash definition. Copied verbatim; the
 * registration below overrides name/label/description/promptGuidelines. */
const definition = createBashToolDefinition(process.cwd());

// ---- daemon client (`superbash --serve`, NDJSON over stdio) ----

type DaemonPending = {
  resolve: (envelope: superbashEnvelope) => void;
  reject: (err: Error) => void;
  onUpdate?: (update: BashResult) => void;
  /** Settle refcounts and drop the abort listener. */
  cleanup: () => void;
  pid?: number;
  aborted?: boolean;
  updateError?: Error;
};

type DaemonState = {
  proc: ChildProcess;
  stdin: PipeStdin;
  stdout: PipeStdout;
  pending: Map<number, DaemonPending>;
  nextId: number;
  buffer: string;
};

/** Child stdio pipes expose libuv refcounting at runtime; @types/node models
 * them as plain streams — structural bridge. */
interface Refable {
  ref(): void;
  unref(): void;
}
interface PipeStdin extends Refable {
  write(chunk: string): boolean;
  end(): void;
  on(event: "error", listener: (err: Error) => void): void;
}
type PipeStdout = NonNullable<ChildProcess["stdout"]> & Refable;

let daemon: DaemonState | undefined;
// Background requests need exclusive workers, but one idle worker can serve
// the next request without another process startup.
let idleJobWorker: DaemonState | undefined;
let jobGeneration = 0;

function killDaemon(state: DaemonState, reason: string): void {
  if (daemon === state) daemon = undefined;
  if (idleJobWorker === state) idleJobWorker = undefined;
  const pendingEntries = [...state.pending.values()];
  state.pending.clear();
  for (const pending of pendingEntries) {
    // The shell runs in a detached group. A broken transport must not leave
    // known commands running after their callers receive an unknown outcome.
    if (pending.pid !== undefined) killProcessGroup(pending.pid);
    pending.cleanup();
    pending.reject(new DaemonError(reason, true));
  }
  try {
    state.stdin.end();
    if (state.proc.pid !== undefined) state.proc.kill();
  } catch {
    // Best effort: a dead daemon needs no cleanup.
  }
}

function startDaemon(): DaemonState {
  const proc = spawn(superbashBin(), ["--serve"], { stdio: ["pipe", "pipe", "ignore"] });
  const state: DaemonState = {
    proc,
    stdin: proc.stdin as unknown as PipeStdin,
    stdout: proc.stdout as unknown as PipeStdout,
    pending: new Map(),
    nextId: 1,
    buffer: "",
  };
  state.stdout.setEncoding("utf8");
  state.stdout.on("data", (chunk: string) => {
    state.buffer += chunk;
    for (;;) {
      const newline = state.buffer.indexOf("\n");
      if (newline === -1) break;
      const line = state.buffer.slice(0, newline);
      state.buffer = state.buffer.slice(newline + 1);
      if (!line.trim()) continue;
      let parsed: (superbashEnvelope & superbashPartial) | undefined;
      try {
        parsed = JSON.parse(line) as superbashEnvelope & superbashPartial;
      } catch {
        killDaemon(state, "unparseable response line");
        return;
      }
      if (!parsed || typeof parsed.id !== "number" || !Number.isSafeInteger(parsed.id)) {
        killDaemon(state, "invalid response id");
        return;
      }
      const id = parsed.id;
      const pending = state.pending.get(id);
      if (!pending) continue;
      if (parsed.partial) {
        if (parsed.pid !== undefined) {
          if (!Number.isSafeInteger(parsed.pid) || parsed.pid <= 1) {
            killDaemon(state, "invalid process id");
            return;
          }
          pending.pid = parsed.pid;
        }
        if ((pending.aborted || pending.updateError) && pending.pid !== undefined) killProcessGroup(pending.pid);
        if (!parsed.started && pending.onUpdate && !pending.updateError) {
          try {
            pending.onUpdate(toPartialResult(parsed));
          } catch (error) {
            // A UI callback must never escape the stream listener and crash the host.
            pending.updateError = new Error(`superbash: output update failed (${String(error)}). Check command effects before retrying.`);
            if (pending.pid !== undefined) killProcessGroup(pending.pid);
          }
        }
        continue;
      }
      if (!(parsed.ok === true && typeof parsed.text === "string" && Number.isInteger(parsed.exit_code)) &&
          !(parsed.ok === false && typeof parsed.error?.kind === "string" && typeof parsed.error.message === "string")) {
        killDaemon(state, "invalid final response");
        return;
      }
      state.pending.delete(id);
      pending.cleanup();
      if (pending.updateError) {
        pending.reject(pending.updateError);
      } else if (pending.aborted) {
        pending.reject(
          new ParityError(new Error(appendStatus(parsed.text ?? "", "Command aborted"))),
        );
      } else {
        pending.resolve(parsed);
      }
    }
  });
  proc.on("error", (err: Error) => killDaemon(state, err.message));
  // Drain complete replies before treating termination as transport loss.
  proc.on("close", () => killDaemon(state, "daemon closed"));
  state.stdout.on("end", () => killDaemon(state, "daemon stdout closed"));
  state.stdout.on("error", () => killDaemon(state, "daemon stdout error"));
  state.stdin.on("error", () => killDaemon(state, "daemon stdin closed"));
  // Idle daemon must not hold the process open.
  (state.stdin as unknown as Refable).unref();
  (state.stdout as unknown as Refable).unref();
  state.proc.unref();
  return state;
}

function ensureDaemon(): DaemonState {
  try {
    daemon ??= startDaemon();
  } catch (err) {
    throw new DaemonError(String(err), false);
  }
  // The OS assigns a pid on successful spawn. Do not submit on a failed
  // spawn's pipes, even though Node reports its error asynchronously.
  if (daemon.proc.pid === undefined) {
    killDaemon(daemon, "spawn failed");
    throw new DaemonError("spawn failed", false);
  }
  return daemon;
}

function request(
  state: DaemonState,
  command: string,
  cwd: string,
  timeout: number | undefined,
  env: Record<string, string>,
  options: { signal?: AbortSignal; onUpdate?: (update: BashResult) => void } = {},
): Promise<superbashEnvelope> {
  const id = state.nextId++;
  const stream = Boolean(options.signal || options.onUpdate);
  const payload = JSON.stringify({ id, command, cwd, timeout, env, stream });
  return new Promise<superbashEnvelope>((resolve, reject) => {
    (state.stdin as unknown as Refable).ref();
    (state.stdout as unknown as Refable).ref();
    state.proc.ref();
    const settle = (): void => {
      if (state.pending.size > 0) return;
      (state.stdin as unknown as Refable).unref();
      (state.stdout as unknown as Refable).unref();
      state.proc.unref();
    };
    const signal = options.signal;
    const onAbort = (): void => {
      const pending = state.pending.get(id);
      if (!pending) return;
      pending.aborted = true;
      if (pending.pid !== undefined) killProcessGroup(pending.pid);
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    const pending: DaemonPending = {
      resolve,
      reject,
      onUpdate: options.onUpdate,
      cleanup: () => {
        settle();
        if (signal) signal.removeEventListener("abort", onAbort);
      },
    };
    state.pending.set(id, pending);
    try {
      state.stdin.write(payload + "\n");
    } catch (err) {
      killDaemon(state, err instanceof Error ? err.message : String(err));
    }
  });
}

/** Kill a shell's whole process group (runner spawns it detached). */
function killProcessGroup(pid: number): void {
  if (process.platform === "win32") return;
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
}

/** The built-in's appendStatus. */
function appendStatus(text: string, status: string): string {
  return text ? text + "\n\n" + status : status;
}

/** Render a streamed partial line as the built-in's onUpdate payload shape. */
function toPartialResult(partial: superbashPartial): BashResult {
  const details = partial.truncation
    ? { truncation: partial.truncation, fullOutputPath: partial.fullOutputPath }
    : undefined;
  return { content: [{ type: "text", text: partial.text ?? "" }], details };
}

/** Make a saved, omitted middle explicit without changing uncompressed output. */
export function addRecoveryNotice(text: string, strategy: string | undefined, fullOutputPath: string | undefined, status = ""): string {
  if ((strategy !== "head-tail" && strategy !== "error-priority") || !fullOutputPath) return text;
  const marker = /^\[\.\.\. omitted \d+ chars \/ (\d+) lines \.\.\.\]$/gm;
  const candidate = text.replace(marker, (_match, lines: string) => `[Omitted ${lines} lines. See log.]`);
  const displayed = status ? appendStatus(candidate, status) : candidate;
  return Buffer.byteLength(displayed) <= BASH_CAP_BYTES && displayed.split("\n").length <= BASH_CAP_LINES
    ? candidate : text;
}

/** Rebuild the built-in's result envelope from a superbash response. */
function toResult(envelope: superbashEnvelope): BashResult {
  const exitCode = envelope.exit_code ?? 0;
  const truncated = envelope.truncated === true;
  // Recovery also covers previews that fit below the legacy truncation threshold.
  let details: { fullOutputPath?: string; truncation?: unknown; compression?: superbashEnvelope["compression"] } | undefined =
    envelope.fullOutputPath ? { fullOutputPath: envelope.fullOutputPath } : undefined;
  if (truncated) {
    // The daemon omits `truncation.content` (it is always an exact prefix of
    // the display text and would double the envelope bytes); restore it here so
    // `details.truncation` is byte-identical to the built-in's.
    const truncation = envelope.truncation as { content?: string } | undefined;
    if (truncation && truncation.content === undefined) {
      // The note is appended after a blank line; everything before it is content.
      const displayText = envelope.text ?? "";
      const noteAt = displayText.indexOf("\n\n[");
      truncation.content = noteAt === -1 ? displayText : displayText.slice(0, noteAt);
    }
    details = { truncation, fullOutputPath: envelope.fullOutputPath };
  }
  // Forward the additive compression metadata so the permission gate can skip
  // its H1 re-truncation for output the Rust engine already pruned to the
  // model budget (otherwise the gate would re-cut rescued error lines).
  if (envelope.compression) {
    details = { ...(details ?? {}), compression: envelope.compression };
  }
  const structuredContent = {
    output: envelope.structured_output ?? "",
    truncated: envelope.structured_truncated === true,
    ...(envelope.structured_truncated === true && envelope.fullOutputPath
      ? { full_output_path: envelope.fullOutputPath }
      : {}),
    exit_code: exitCode,
    wall_time_seconds: envelope.wall_time_seconds ?? 0,
  };
  const status = exitCode !== 0 ? `Command exited with code ${exitCode}` : "";
  const text = addRecoveryNotice(envelope.text ?? "", envelope.compression?.strategy, envelope.fullOutputPath, status);
  if (exitCode !== 0) {
    let preview = appendStatus(text, status);
    // nvm is a shell function, deliberately not loaded when Node is usable.
    // Add a small error-only hint, keeping the exit receipt and native cap.
    if (exitCode === 127 && /(?:^|\n)(?:[^:\n]+: )?(?:line \d+: )?nvm: command not found\b/.test(text)) {
      const hinted = appendStatus(`${text}\nUse node on PATH or load nvm in this call if a different version is required.`, status);
      if (Buffer.byteLength(hinted) <= BASH_CAP_BYTES && hinted.split("\n").length <= BASH_CAP_LINES)
        preview = hinted;
    }
    if (exitCode === 127 && /(?:^|\n)(?:[^:\n]+: )?(?:line \d+: )?python: command not found\b/.test(text)) {
      const hinted = appendStatus(`${text}\nUse python3 if available. Check prior effects before retrying.`, status);
      if (Buffer.byteLength(hinted) <= BASH_CAP_BYTES && hinted.split("\n").length <= BASH_CAP_LINES)
        preview = hinted;
    }
    if (exitCode === 2 && /(?:^|\n)rg: [^\n]*[*?][^\n]*: No such file or directory/.test(text)) {
      const hinted = appendStatus(`${text}\nUse rg -g 'pattern' to filter paths without expanding shell globs.`, status);
      if (Buffer.byteLength(hinted) <= BASH_CAP_BYTES && hinted.split("\n").length <= BASH_CAP_LINES)
        preview = hinted;
    }
    if (exitCode === 1 && /(?:^|\n)(?:\/bin\/)?cat: illegal option -- A(?:\n|$)/.test(text)) {
      const hinted = appendStatus(text + "\nUse cat -vet to show invisible characters on this host.", status);
      if (Buffer.byteLength(hinted) <= BASH_CAP_BYTES && hinted.split("\n").length <= BASH_CAP_LINES)
        preview = hinted;
    }
    return {
      content: [{ type: "text", text: preview }],
      details,
      structuredContent,
      isError: true,
    };
  }
  // A later shell command can mask an earlier Python failure with exit 0.
  // Keep the actual exit status intact while making the traceback visible.
  const warning = exitCode === 0 && /(?:^|\n)Traceback \(most recent call last\):/.test(text)
    ? "Python traceback seen despite exit 0. Check earlier effects; use && to stop on failure."
    : maskedNodeTestReceipt(text, exitCode);
  const warned = warning ? appendStatus(text, warning) : text;
  const preview = Buffer.byteLength(warned) <= BASH_CAP_BYTES && warned.split("\n").length <= BASH_CAP_LINES
    ? warned : text;
  return { content: [{ type: "text", text: preview }], details, structuredContent };
}

import { checkReviewedDispatch } from "../permission-gate/operation-consent.ts";
import { waitForJob } from "./job-wait.ts";

export default function superbashExtension(pi: ExtensionAPI): void {
  if (extensionDisabled("superbash")) return;
  const jobs = new Map<string, BackgroundJob>();
  // Each poll is a snapshot. Expanding a past status must not advance its clock.
  const statusDetails = new WeakMap<object, {
    elapsed: number; label: string; command: string; outputHint: string; hasOutput: boolean; unchanged: boolean; exitCode?: number;
  }>();
  const shownJobOutput = new WeakMap<BackgroundJob, string>();
  const foreground = new Set<AbortController>();
  let scopedTests = false;
  registerOnDemandExtensions(pi);
  announceNativeTool("superbash", fileURLToPath(import.meta.url));

  pi.on("tool_result", (event) => {
    if (event.toolName !== "superbash" ||
        event.content.some((block) => block.type !== "text")) return;
    const text = event.content.map((block) => block.type === "text" ? block.text : "").join("\n");
    const cues = [scopeCue(text), scopeTestReceipt(text, scopedTests)].filter((cue): cue is string => Boolean(cue));
    if (!cues.length) return;
    return { content: [...event.content, ...cues.map(text => ({ type: "text" as const, text }))], structuredContent: event.structuredContent };
  });

  pi.on("session_shutdown", () => {
    jobGeneration++;
    if (idleJobWorker) killDaemon(idleJobWorker, "session ended");
    for (const controller of foreground) controller.abort();
    for (const job of jobs.values()) if (job.state === "running") job.controller.abort();
    jobs.clear();
  });

  pi.on("before_agent_start", (event) => {
    if (event.messageType === "user") scopedTests = scopedTestRequest(event.prompt);
    const options = event.systemPromptOptions;
    if (options.customPrompt || options.forceSystemPrompt !== undefined) return;
    if (event.messageType === "user" && options.selectedTools.includes("superbash") && scopedJavaScriptTests(event.prompt)) {
      const rules = options.toolGuidelines.superbash ??= [];
      if (!rules.includes(SCOPE_PLAN_GUIDANCE)) rules.push(SCOPE_PLAN_GUIDANCE);
    }
    if (event.messageType === "user" && options.selectedTools.includes("superbash") && decimalParsingRequest(event.prompt)) {
      const rules = options.toolGuidelines.superbash ??= [];
      if (!rules.includes(DECIMAL_GUIDANCE)) rules.push(DECIMAL_GUIDANCE);
    }
    // Reveal the indexer only for session-history requests. Its runtime and
    // full tool schema stay unloaded until explicitly enabled.
    if (isSessionRequest(event) && options.selectedTools.includes("superbash") &&
        !options.customPrompt && options.forceSystemPrompt === undefined &&
        existsSync(resolve(extDir, "../../bin/pidx"))) {
      const rules = options.toolGuidelines.superbash;
      if (rules && !rules.some(rule => rule.startsWith("For Pi session usage or lifecycle questions,")))
        rules.push("For Pi session analysis, use `pidx --report usage`, `pidx --report lifecycle`, or `pidx --report audit`. For scoped logs add `--sessions-dir DIR --state PATH`.");
    }
    if (!options.selectedTools.includes("superbash") || options.customPrompt ||
        options.forceSystemPrompt !== undefined || options.sections.docs !== undefined) return;
    const paths = [getReadmePath(), getDocsPath(), getExamplesPath()];
    const root = dirname(paths[0]);
    // Name the shared package directory once; keep explicit paths for split installs.
    const locations = paths.every((path) => dirname(path) === root)
      ? `${root} (${paths.map((path) => basename(path)).join(", ")})`
      : paths.join("; ");
    options.sections.docs = `For Pi, SDK or resource questions: ${locations}. Before changing the harness, read relevant docs and examples in full; follow cross-references.`;
  });

  async function execute(
    toolCallId: string,
    params: BashParams,
    signal?: AbortSignal,
    onUpdate?: (update: BashResult) => void,
    ctx?: ExecContext,
  ): Promise<BashResult> {
    const command = typeof params?.command === "string" ? params.command : "";
    if (!command.trim()) throw new Error("superbash: empty command");
    validateWait(params.waitMs);
    if (params.action && !["run", "status", "cancel"].includes(params.action))
      throw new Error("superbash: invalid action");
    if (signal?.aborted) throw new Error("Command aborted");
    if (params.action === "status" || params.action === "cancel") {
      const job = jobs.get(command);
      if (!job) {
        // Never infer a job from a short handle, especially for cancellation.
        // Recover status mistakes with current session handles only; no terminal history.
        const running = params.action === "status"
          ? [...jobs.entries()].filter(([, candidate]) => candidate.state === "running").map(([id]) => id)
          : [];
        const hint = running.length ? ` Active job IDs: ${running.join(", ")}.` : "";
        throw new Error("superbash: unknown job ID in this session; use the full job ID from the run result, not a prefix." + hint);
      }
      if (params.action === "cancel" && job.state === "running") job.controller.abort();
      await waitForJob(job, params.waitMs ?? 0, signal);
      return jobResult(command, job);
    }
    const cwd = ctx?.cwd ?? process.cwd();
    const timeout = typeof params.timeout === "number" ? params.timeout : undefined;
    // Validate before dispatching: the built-in rejects a bad timeout with a
    // thrown error, which must not fall open to a second spawn attempt.
    resolveTimeout(timeout);
    // The built-in checks the signal before spawning and rejects with a bare
    // "Command aborted"; mirror that for an already-aborted call. Mid-run
    // cancellation still needs daemon-side support.
    if (signal?.aborted) throw new Error("Command aborted");
    const env = buildEnv(ctx);
    // The built-in emits one empty update up front; mirror it.
    if (onUpdate) onUpdate({ content: [], details: undefined });
    if (signal?.aborted) throw new Error("Command aborted");
    checkReviewedDispatch(params, "superbash", toolCallId, cwd, signal, command);
    if (params.waitMs !== undefined) {
      if ([...jobs.values()].filter((job) => job.state === "running").length >= MAX_RUNNING_JOBS)
        throw new Error("superbash: too many running jobs");
      for (const [id, job] of jobs) {
        if (jobs.size < MAX_RETAINED_JOBS) break;
        if (job.state !== "running") jobs.delete(id);
      }
      const id = randomUUID();
      const controller = new AbortController();
      // The daemon processes requests serially. Give each background job its
      // own worker so foreground calls and other jobs remain responsive.
      const worker = idleJobWorker ?? startDaemon();
      idleJobWorker = undefined;
      const generation = jobGeneration;
      let reusable = false;
      if (worker.proc.pid === undefined) {
        killDaemon(worker, "spawn failed");
        throw new DaemonError("spawn failed", false);
      }
      const job: BackgroundJob = {
        controller, command, startedAt: performance.now(), state: "running", done: Promise.resolve(), waiters: new Set(),
      };
      jobs.set(id, job);
      job.done = request(worker, command, cwd, timeout, env, {
        signal: controller.signal, onUpdate: (update) => { job.latest = update; },
      })
        .then((envelope) => {
          reusable = envelope.ok && !controller.signal.aborted;
          if (controller.signal.aborted) job.state = "cancelled";
          else if (!envelope.ok) {
            job.state = "failed";
            job.result = { isError: true, content: [{ type: "text", text: envelope.error?.message ?? "Native execution failed" }] };
          } else {
            job.state = (envelope.exit_code ?? 0) === 0 ? "finished" : "failed";
            job.result = toResult(envelope);
          }
        }, (error: Error) => {
          job.state = controller.signal.aborted ? "cancelled" : "failed";
          job.result = { isError: true, content: [{ type: "text", text: error.message }] };
        }).finally(() => {
          job.endedAt = performance.now();
          job.latest = undefined;
          if (reusable && generation === jobGeneration && !idleJobWorker && worker.proc.exitCode === null)
            idleJobWorker = worker;
          else killDaemon(worker, "background job ended");
          for (const notify of job.waiters) notify();
          job.waiters.clear();
        });
      try {
        await waitForJob(job, params.waitMs, signal);
      } catch (error) {
        controller.abort();
        // Keep counting the job until cancellation settles. No caller received
        // its handle, so it has no result to retain after that.
        void job.done.then(() => jobs.delete(id), () => jobs.delete(id));
        throw error;
      }
      // A completed initial wait needs no handle. Keep the ordinary tool result
      // compact and retain jobs only when the caller can poll them.
      if (job.state !== "running" && job.result) {
        jobs.delete(id);
        return job.result;
      }
      return jobResult(id, job, true);
    }
    try {
      // The native server handles requests serially. A concurrent call needs
      // its own worker so it can finish or be cancelled independently.
      const primary = ensureDaemon();
      const worker = primary.pending.size ? startDaemon() : primary;
      const controller = new AbortController();
      const abort = () => controller.abort();
      foreground.add(controller);
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
      let envelope: superbashEnvelope;
      try {
        if (worker.proc.pid === undefined) throw new DaemonError("spawn failed", false);
        envelope = await request(worker, command, cwd, timeout, env, { signal: controller.signal, onUpdate });
      } finally {
        foreground.delete(controller);
        signal?.removeEventListener("abort", abort);
        if (worker !== primary) killDaemon(worker, "concurrent call ended");
      }
      if (!envelope.ok) {
        // The built-in THROWS for a missing cwd and for a timeout (it does not
        // return an error result). Rethrow those two so callers observe the same
        // failure shape; other native errors are terminal.
        const kind = envelope.error?.kind;
        if (kind === "spawn" || kind === "timeout") {
          throw new ParityError(new Error(envelope.error?.message ?? kind));
        }
        throw new Error(`superbash: native execution failed (${envelope.error?.message ?? "unknown"})`);
      }
      return toResult(envelope);
    } catch (err) {
      // A deliberate parity rethrow (spawn/timeout) must propagate untouched —
      // transport failures throw: Rust is the executor, no built-in rung.
      if (err instanceof ParityError) throw err.cause;
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      throw err;
    }
  }

  pi.registerTool({
    ...definition,
    renderShell: "self",
    parameters: Type.Object({
      command: Type.String({ minLength: 1, description: "Shell command or full job ID" }),
      timeout: Type.Optional(Type.Number({ description: "Timeout in seconds" })),
      waitMs: Type.Optional(Type.Integer({ minimum: 0, maximum: 30000,
        description: "Wait for completion (ms); run returns ID if still running." })),
      action: Type.Optional(Type.String({ enum: ["run", "status", "cancel"],
        description: "Default run; status/cancel use the full job ID." })),
    }),
    name: "superbash",
    label: "superbash",
    description:
      "Run shell commands. Combined stdout/stderr preview: 40 lines / 2 KB. Full output saved when possible. No auto-replay.",
    promptSnippet: "Run shell commands with bounded output",
    promptGuidelines: [
      "Check effects before retrying. Page saved Full output via shell. Do not rerun to recover it.",
      "Ordinary calls omit timeout, waitMs and action. For background use waitMs. Await status: waitMs=10000-30000.",
      "session cwd. Activate toolchains and cd in the same call. timeout (seconds), not GNU timeout.",
      "npx for missing CLIs may install them; avoid it.",
      "Use a newline before >>.",
      "Small edits: replace exact text after checking its match count. New files: quoted heredocs. Avoid temporary files.",
      "Paths: fd. scoped rg -l (files) first, rg -nH -o (locations/text). Read nearby. -F for literals. -m only to sample per file.",
      "git diff --stat first. git diff -- <path> for patch; --cached for staged.",
      "Batch known independent reads ≤2KB; sequence dependencies. Read source/tests together; verify with tests.",
    ],
    execute: execute as typeof definition.execute,
    renderResult(result, options, theme, context) {
      // The native stream already throttles output. Draw each delivered
      // update immediately so fresh diagnostics do not wait on a second timer.
      const args = context.args as BashParams | undefined;
      const isJobControl = args?.action === "status" || args?.action === "cancel";
      const path = result.details?.fullOutputPath;
      let isJobStart = false;
      let jobHeading: string | undefined;
      let jobState: string | undefined;
      // Change only the terminal view. The caller still needs the actual
      // handle and recovery path for status, cancellation, and output paging.
      const content = result.content.map((block, i) => {
        if (block.type !== "text" || (!path && !isJobControl && args?.waitMs === undefined)) return block;
        const lines = block.text.split("\n");
        if (i === 0) {
          const job = /^Job ([0-9a-f-]{36}): (running|cancelling|finished|cancelled|failed)(.*)$/.exec(lines[0]);
          isJobStart = args?.waitMs !== undefined && !isJobControl && job?.[3] === JOB_START_HINT;
          if (job && (isJobStart || (isJobControl && job[1] === args?.command && (job[3] === "" || job[3] === JOB_WAIT_HINT)))) {
            jobState = job[2];
            const running = job[2] === "running";
            lines[0] = running ? "Running in background" : "Job " + job[2];
            // In a collapsed status poll, omit the routine nvm success banner
            // only at the start of the preview. Keep diagnostics, the expanded
            // view, and the model-facing result exactly as received.
            if (args?.action === "status" && running && !options.expanded &&
                /^Now using node v\d+\.\d+\.\d+ \(npm v\d+\.\d+\.\d+\)$/.test(lines[1] ?? ""))
              lines.splice(1, 1);
            if (isJobControl) {
              let display = statusDetails.get(context.state);
              const liveJob = jobs.get(job[1]);
              if (!display && liveJob) {
                const end = running || job[2] === "cancelling"
                  ? performance.now() : liveJob.endedAt ?? performance.now();
                const oneLine = liveJob.command.trim().split(/\r?\n/, 1)[0].replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
                const compact = compactRecoveryPaths(oneLine);
                const label = compact.length > 60 ? compact.slice(0, 59) + "…" : compact;
                const output = lines.slice(1).join("\n");
                const unchanged = Boolean(output) && output === shownJobOutput.get(liveJob);
                if (output) shownJobOutput.set(liveJob, output);
                const exitCode = (liveJob.result?.structuredContent as { exit_code?: number } | undefined)?.exit_code;
                display = {
                  elapsed: Math.max(0, (end - liveJob.startedAt) / 1000),
                  label, command: liveJob.command, hasOutput: Boolean(output.trim()), unchanged, exitCode,
                  outputHint: liveJob.lastPreview || liveJob.latest?.content[0]?.text ? "No new output" : "No output yet",
                };
                statusDetails.set(context.state, display);
              }
              if (display) {
                const state = job[2][0].toUpperCase() + job[2].slice(1);
                lines[0] = state + " · " + display.elapsed.toFixed(1) + "s";
                if (running && display.hasOutput && !display.unchanged) lines[0] += " · New output";
                if ((job[2] === "finished" || job[2] === "failed") && display.exitCode !== undefined)
                  lines[0] += " · Exit " + display.exitCode;
                lines.splice(1, 0, "$ " + (options.expanded ? display.command : display.label));
                if (!options.expanded && display.unchanged && (running || job[2] === "finished"))
                  lines.splice(2, lines.length - 2, "No new output");
                else if (running && !lines.slice(2).some(line => line.trim()))
                  lines.push(display.outputHint);
              }
            }
            // The built-in preview keeps the last five visual lines. Job
            // identity and state belong outside that truncation, even when
            // a single diagnostic wraps across the entire preview.
            jobHeading = lines.splice(0, isJobControl && statusDetails.has(context.state) ? 2 : 1).join("\n");
          }
        }
        const index = path ? shellRecoveryLine(lines, path) : -1;
        if (index >= 0 && path) {
          const receipt = "Full output: " + path + "]";
          lines[index] = lines[index].startsWith("… [output capped: ")
            ? "[Output capped. Full output saved]"
            : lines[index].slice(0, -receipt.length) + "Full output saved]";
        }
        const text = lines.join("\n");
        return text === block.text ? block : { ...block, text };
      });
      const details = path ? { ...result.details, fullOutputPath: undefined } : result.details;
      // Keep the completion receipt in one place. Job polls have no command duration.
      const duration = context.durationMs;
      const completed = !options.isPartial && !isJobControl && !isJobStart && duration !== undefined;
      const hideTiming = isJobControl || isJobStart || completed;
      let displayContent = content;
      let exitCode: number | undefined;
      if (completed) {
        const last = content.at(-1);
        const status = context.isError && last?.type === "text"
          ? /(?:\n\n|^)Command exited with code (\d+)$/.exec(last.text) : null;
        exitCode = status ? Number(status[1]) : context.isError ? undefined : 0;
        if (status && last?.type === "text") {
          displayContent = [...content.slice(0, -1), { ...last, text: last.text.slice(0, status.index) }];
        }
      }
      if (hideTiming) {
        const timingState = context.state as { startedAt?: number };
        timingState.startedAt = undefined; // Built-in renderer still cleans up any timer.
      }
      const testFailuresReported = !options.isPartial &&
        (exitCode === 0 || (isJobControl && jobState === "finished")) &&
        result.content.some(block => block.type === "text" && /\b(?:Test Files|Tests)\s+[1-9]\d*\s+failed\b/.test(block.text));
      const view = context.lastComponent instanceof ShellResultView ? context.lastComponent : new ShellResultView(theme);
      view.theme = theme;
      view.hasDiff = displayContent.some(block => block.type === "text" && DIFF_MARKER.test(stripTerminalSequences(block.text)));
      const component = definition.renderResult!({ ...result, content: displayContent, details }, options, theme,
        { ...context, lastComponent: view, durationMs: hideTiming ? undefined : context.durationMs });
      if (jobHeading && component instanceof Container)
        component.children.unshift(new Text(theme.fg("muted", "\n" + jobHeading), 0, 0));
      // A quick success needs no extra status row. Failures always get a receipt.
      if (completed && (context.isError || duration >= 50 || testFailuresReported) && component instanceof Container) {
        const status = exitCode === undefined ? "Failed" : `Exit ${exitCode}`;
        const timing = duration >= 50 ? ` · Took ${(duration / 1000).toFixed(1)}s` : "";
        const statusTone = context.isError ? "error" : testFailuresReported ? "warning" : "success";
        component.addChild(new Text(theme.fg(statusTone, status + timing), 0, 0));
      }
      if (testFailuresReported && component instanceof Container)
        component.addChild(new Text(theme.fg("warning", "Test failures reported in output"), 0, 0));
      return component;
    },
    renderCall(args, theme, context) {
      const action = (args as BashParams).action;
      const command = typeof args.command === "string" ? args.command : "";
      const label = action === "status" ? "job status" : action === "cancel" ? "cancel job"
        : context?.expanded ? command : compactRecoveryPaths(command);
      const expanded = context?.expanded ?? false;
      const [firstLine, nextLine] = label.split(/\r?\n/, 2);
      const preview = nextLine === undefined ? firstLine : `${firstLine} ...`;
      let text = theme.fg("accent", theme.bold("superbash ")) + theme.fg("text", expanded ? label : preview);
      if (args.timeout) text += theme.fg("dim", ` (timeout ${args.timeout}s)`);
      return expanded ? new Text(text, 0, 0) : new TruncatedText(text);
    },
  });
}

/** Test affordance: kill the daemon so suites can exercise the cold-start
 * paths mid-process. */
export function __resetDaemonForTest(): void {
  if (daemon) killDaemon(daemon, "test reset");
  if (idleJobWorker) killDaemon(idleJobWorker, "test reset");
}
