/**
 * pibash — native shell tool registered as its own tool.
 *
 * Registers a distinct tool named `pibash` alongside the built-in `bash`.
 * Parameters are copied verbatim from `createBashToolDefinition` so the
 * schema matches; name/label/description/promptGuidelines are pibash-specific
 * and steer the model to pibash for shell work. permission-gate treats
 * `pibash` calls as bash-kind (H1 output cap, R10 re-run guard, destructive
 * analysis, mutation tracking), so gate protection is retained.
 *
 * Dispatch once over id-matched NDJSON to a lazy `bin/pibash --serve` worker.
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

import { homedir } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createBashToolDefinition,
  getDocsPath,
  getExamplesPath,
  getReadmePath,
  type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { BASH_CAP_BYTES, BASH_CAP_LINES } from "../permission-gate/bounds.gen.ts";
import { shellRecoveryLine } from "../permission-gate/rules/shell-recovery.ts";

class DaemonError extends Error {
  constructor(reason: string, submitted: boolean) {
    super(submitted
      ? `pibash: outcome unknown (${reason}). Check command effects before retrying.`
      : `pibash: native daemon unavailable (${reason}) — rebuild via scripts/setup.sh`);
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
const PIBASH_BIN = resolve(extDir, "../../bin/pibash");

/** Binary path; `PI_BASH_BIN` overrides (parity tests / non-standard installs). */
const pibashBin = (): string => process.env.PI_BASH_BIN || PIBASH_BIN;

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

/** pibash's stdout contract (crate docs, `rust-tools/pibash`). */
type PibashEnvelope = {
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
type PibashPartial = {
  id?: number;
  partial?: boolean;
  started?: boolean;
  pid?: number;
  text?: string;
  truncation?: unknown;
  fullOutputPath?: string;
};

type BashParams = { command: string; timeout?: number };

/** Structural result shape — the only contract pibash rebuilds. */
type BashResult = {
  content: { type: "text"; text: string }[];
  details?: unknown;
  structuredContent?: unknown;
  isError?: boolean;
};

/** Schema/prompt source: the built-in bash definition. Copied verbatim; the
 * registration below overrides name/label/description/promptGuidelines. */
const definition = createBashToolDefinition(process.cwd());

// ---- daemon client (`pibash --serve`, NDJSON over stdio) ----

type DaemonPending = {
  resolve: (envelope: PibashEnvelope) => void;
  reject: (err: Error) => void;
  onUpdate?: (update: BashResult) => void;
  /** Settle refcounts and drop the abort listener. */
  cleanup: () => void;
  pid?: number;
  aborted?: boolean;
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

function killDaemon(state: DaemonState, reason: string): void {
  if (daemon === state) daemon = undefined;
  const pendingEntries = [...state.pending.values()];
  state.pending.clear();
  for (const pending of pendingEntries) {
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
  const proc = spawn(pibashBin(), ["--serve"], { stdio: ["pipe", "pipe", "ignore"] });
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
      let parsed: (PibashEnvelope & PibashPartial) | undefined;
      try {
        parsed = JSON.parse(line) as PibashEnvelope & PibashPartial;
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
        if (parsed.pid !== undefined) pending.pid = parsed.pid;
        if (pending.aborted && pending.pid !== undefined) killProcessGroup(pending.pid);
        if (!parsed.started && pending.onUpdate) pending.onUpdate(toPartialResult(parsed));
        continue;
      }
      if (!(parsed.ok === true && typeof parsed.text === "string" && Number.isInteger(parsed.exit_code)) &&
          !(parsed.ok === false && typeof parsed.error?.kind === "string" && typeof parsed.error.message === "string")) {
        killDaemon(state, "invalid final response");
        return;
      }
      state.pending.delete(id);
      pending.cleanup();
      if (pending.aborted) {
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
): Promise<PibashEnvelope> {
  const id = state.nextId++;
  const stream = Boolean(options.signal || options.onUpdate);
  const payload = JSON.stringify({ id, command, cwd, timeout, env, stream });
  return new Promise<PibashEnvelope>((resolve, reject) => {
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
function toPartialResult(partial: PibashPartial): BashResult {
  const details = partial.truncation
    ? { truncation: partial.truncation, fullOutputPath: partial.fullOutputPath }
    : undefined;
  return { content: [{ type: "text", text: partial.text ?? "" }], details };
}

/** Make a saved, omitted middle explicit without changing uncompressed output. */
export function addRecoveryNotice(text: string, strategy: string | undefined, fullOutputPath: string | undefined, status = ""): string {
  if (strategy !== "head-tail" || !fullOutputPath) return text;
  const marker = /\n\n(\[\.\.\. omitted \d+ chars \/ \d+ lines \.\.\.\])\n\n/;
  const match = marker.exec(text);
  if (!match) return text;
  const replacement = `\n\n${match[1]} [Omitted lines may matter; see saved output.]\n\n`;
  const candidate = text.slice(0, match.index) + replacement + text.slice(match.index + match[0].length);
  const displayed = status ? appendStatus(candidate, status) : candidate;
  return Buffer.byteLength(displayed) <= BASH_CAP_BYTES && displayed.split("\n").length <= BASH_CAP_LINES
    ? candidate : text;
}

/** Rebuild the built-in's result envelope from a pibash response. */
function toResult(envelope: PibashEnvelope): BashResult {
  const exitCode = envelope.exit_code ?? 0;
  const truncated = envelope.truncated === true;
  // Recovery also covers previews that fit below the legacy truncation threshold.
  let details: { fullOutputPath?: string; truncation?: unknown; compression?: PibashEnvelope["compression"] } | undefined =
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
    return {
      content: [{ type: "text", text: preview }],
      details,
      structuredContent,
      isError: true,
    };
  }
  return { content: [{ type: "text", text }], details, structuredContent };
}

import { checkReviewedDispatch } from "../permission-gate/operation-consent.ts";

export default function pibashExtension(pi: ExtensionAPI): void {
  announceNativeTool("pibash", fileURLToPath(import.meta.url));

  pi.on("before_agent_start", (event) => {
    const options = event.systemPromptOptions;
    if (!options.selectedTools.includes("pibash") || options.customPrompt ||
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
    if (!command.trim()) throw new Error("pibash: empty command");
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
    checkReviewedDispatch(params, "pibash", toolCallId, cwd, signal, command);
    try {
      const envelope = await request(ensureDaemon(), command, cwd, timeout, env, { signal, onUpdate });
      if (!envelope.ok) {
        // The built-in THROWS for a missing cwd and for a timeout (it does not
        // return an error result). Rethrow those two so callers observe the same
        // failure shape; other native errors are terminal.
        const kind = envelope.error?.kind;
        if (kind === "spawn" || kind === "timeout") {
          throw new ParityError(new Error(envelope.error?.message ?? kind));
        }
        throw new Error(`pibash: native execution failed (${envelope.error?.message ?? "unknown"})`);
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
    name: "pibash",
    label: "pibash",
    description:
      "Run a shell command and capture stdout/stderr. Preview: 40 lines / 2KB. Full output saved when possible. No automatic replay.",
    promptGuidelines: [
      "Check effects before retrying. If needed, page saved Full output with shell commands instead of rerunning.",
      "Each call starts at session cwd; activate toolchains and cd in that call. Set timeout (seconds), not GNU timeout.",
      "Never run missing CLIs via npx; it may fetch packages.",
      "For line-oriented files, ensure a final newline before >>.",
      "Use fd for paths, scoped rg -l for matching files, rg -nH -o for hit locations and matched text, and shell commands for surrounding lines. Use -F for literals; -m to cap matches per file only when sampling.",
      "For Git review, use git diff --stat for scope and git diff -- <path> for detail; keep --cached for staged changes. A summary is not a patch review.",
      ...(definition.promptGuidelines ?? []),
    ],
    execute: execute as typeof definition.execute,
    renderResult(result, options, theme, context) {
      const path = result.details?.fullOutputPath;
      if (!path) return definition.renderResult!(result, options, theme, context);
      // Sanitize the rendered copy only. The model and RPC callers still
      // need the real receipt to page the saved output without replay.
      const receipt = "Full output: " + path + "]";
      const content = result.content.map((block) => {
        if (block.type !== "text" || !block.text.includes(receipt)) return block;
        const lines = block.text.split("\n");
        const index = shellRecoveryLine(lines, path);
        if (index >= 0) lines[index] = lines[index].startsWith("… [output capped: ")
          ? "[Output capped. Full output saved]"
          : lines[index].slice(0, -receipt.length) + "Full output saved]";
        return { ...block, text: lines.join("\n") };
      });
      const details = { ...result.details, fullOutputPath: undefined };
      return definition.renderResult!({ ...result, content, details }, options, theme, context);
    },
    renderCall(args, theme) {
      let text = theme.fg("success", theme.bold("pibash ")) + theme.fg("text", args.command);
      if (args.timeout) text += theme.fg("dim", ` (timeout ${args.timeout}s)`);
      return new Text(text, 0, 0);
    },
  });
}

/** Test affordance: kill the daemon so suites can exercise the cold-start
 * paths mid-process. */
export function __resetDaemonForTest(): void {
  if (daemon) killDaemon(daemon, "test reset");
}
