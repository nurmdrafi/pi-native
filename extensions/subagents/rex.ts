import { execFile, execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { basename } from "node:path";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const cliOptions = { encoding: "utf8", timeout: 5_000, maxBuffer: 80 * 1024 * 1024 } as const;
const blockId = /^block:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sessionId = /^session:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ownedSessions = new Map<string, string>();
let runner: ((args: string[]) => string) | null = null;
let parentOverride: (() => string | undefined) | null = null;

function run(args: string[]): string {
  return runner ? runner(args) : execFileSync("rex", args, { ...cliOptions, stdio: ["ignore", "pipe", "pipe"] });
}

async function runAsync(args: string[], signal?: AbortSignal): Promise<string> {
  return runner ? runner(args) : (await execFileAsync("rex", args, { ...cliOptions, signal })).stdout;
}

export function isRexAvailable(): boolean {
  if (runner) return true;
  try {
    // Check the actual CLI on this host; help does not contact or start a server.
    run(["new", "--help"]);
    return true;
  } catch {
    return false;
  }
}

export function rexSetupHint(): string {
  return `Install a Rex CLI supported on this host (${process.platform}/${process.arch}) and put rex on PATH. Core Pi setup does not require Rex.`;
}

export function agentsSessionNameFor(repoRoot: string): string {
  const root = repoRoot.trim();
  const slug = basename(root).toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 24);
  return `pi-agents-${slug || "project"}-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`;
}

export function shellEscape(s: string): string {
  return "'" + s.replace(/'/g, "'\\''") + "'";
}

/** Rex v1.0.1 reports an explicit missing ID separately from connection failures. */
export function isPaneNotFound(err: unknown): boolean {
  const failure = err as { stderr?: string; message?: string } | null;
  const text = String(failure?.stderr || failure?.message || "");
  return /^Error: block target "(block:[\da-f-]+)" not found: session scope: no open block has ID "\1"\s*$/im.test(text);
}

function target(surface: string): string[] {
  if (!blockId.test(surface)) throw new Error("Invalid Rex block ID");
  // The block ID also selects its session, even if its tab was moved.
  return ["-s", surface, "-b", surface];
}

function processArgs(surface: string): string[] {
  return ["block", "call", ...target(surface), "process", "--autostart=false"];
}

/** An inherited REX_BLOCK can point at a different terminal. Only split if
 * Rex's local terminal process is Pi or an ancestor of Pi. */
function parentBlock(): string | undefined {
  if (parentOverride) return parentOverride();
  const block = process.env.REX_BLOCK;
  if (!block || !blockId.test(block) || process.env.SSH_CONNECTION) return;
  try {
    const { child, foreground } = JSON.parse(run(processArgs(block)));
    const candidates = [child?.pid, foreground?.pid].filter((pid) => Number.isSafeInteger(pid) && pid > 1);
    if (!candidates.length) return;
    const processes = new Map<number, { parent: number; tty: string }>();
    const rows = execFileSync("ps", ["-axo", "pid=,ppid=,tty="], { encoding: "utf8", timeout: 2_000 });
    for (const row of rows.trim().split("\n")) {
      const [pid, parent, tty] = row.trim().split(/\s+/);
      processes.set(Number(pid), { parent: Number(parent), tty });
    }
    const tty = processes.get(process.pid)?.tty;
    if (!tty || /^\?+$/.test(tty)) return;
    for (let pid = process.pid; pid > 1; ) {
      const current = processes.get(pid);
      if (!current || current.tty !== tty) break;
      if (candidates.includes(pid)) return block;
      if (current.parent === pid) break;
      pid = current.parent;
    }
  } catch {
    // A stale target or an unverified identity is not permission to split it.
  }
}

/** Atomic launch: Rex creates a terminal already running the command. Outside
 * a verified parent, each child owns a detached, project-labelled session. */
export function createSurfaceRunning(name: string, command: string, project = agentsSessionNameFor(process.cwd())): string {
  const args = ["--cwd", process.cwd(), "--env", "PATH", "--shell=none", "--keep-open", "--json", "--", "/bin/bash", "-c", command];
  const parent = parentBlock();
  if (parent) {
    try {
      const result = JSON.parse(run(["split", ...target(parent), "--autostart=false", "--split=right", "--focus=false", ...args]));
      if (result.anchor_id !== parent || !blockId.test(result.block_ids?.[0] ?? "")) {
        throw new Error("Rex returned an invalid split result");
      }
      return result.block_ids[0];
    } catch (error) {
      // Only retry a definitive absence. Retrying a timeout could double-launch.
      if (!isPaneNotFound(error)) throw error;
    }
  }
  const result = JSON.parse(run(["new", `${project}-${name}`, ...args]));
  const surface = result.initial_windows?.[0]?.block_ids?.[0];
  if (!sessionId.test(result.session_id ?? "") || !blockId.test(surface ?? "")) {
    throw new Error("Rex returned an invalid detached launch result");
  }
  ownedSessions.set(surface, result.session_id);
  return surface;
}

export function ownedSessionFor(surface: string): string | undefined {
  return ownedSessions.get(surface);
}

export function rememberOwnedSession(surface: string, session?: string): void {
  if (blockId.test(surface) && session && sessionId.test(session)) ownedSessions.set(surface, session);
}

export function sendCommand(surface: string, command: string): void {
  run(["send", ...target(surface), "--autostart=false", "--", command]);
  run(["send-key", ...target(surface), "--autostart=false", "enter"]);
}

export function sendInterrupt(surface: string): void {
  run(["send-key", ...target(surface), "--autostart=false", "ctrl+c"]);
}

export function readScreen(surface: string, lines = 50): string {
  return run(captureArgs(surface)).replace(/\n$/, "").split("\n").slice(-lines).join("\n");
}

function captureArgs(surface: string): string[] {
  return ["capture", ...target(surface), "--autostart=false", "--trim", "--unwrap"];
}

export function closeSurface(surface: string): void {
  if (!blockId.test(surface)) return;
  try {
    run(["block", "close", "-s", surface, "--autostart=false", surface]);
  } catch (error) {
    if (!isPaneNotFound(error)) throw error;
  }
  const session = ownedSessions.get(surface);
  if (!session) return;
  ownedSessions.delete(surface);
  // Do not kill a session the user has since populated with other panes.
  try {
    const { blocks } = JSON.parse(run(["block", "ls", "-s", session, "--json", "--autostart=false"]));
    if (Array.isArray(blocks) && blocks.length === 0) run(["kill", "--autostart=false", session]);
  } catch {
    // Best effort; never guess ownership or sweep global sessions.
  }
}

type ProcessState = { kind: "present"; exitCode?: number } | { kind: "gone" } | { kind: "unknown" };

async function processState(surface: string, signal?: AbortSignal): Promise<ProcessState> {
  // Records without a full Rex block ID cannot identify a live block.
  if (!blockId.test(surface)) return { kind: "gone" };
  try {
    const state = JSON.parse(await runAsync(processArgs(surface), signal));
    if (Number.isInteger(state?.last_exit?.exit_code)) return { kind: "present", exitCode: state.last_exit.exit_code };
    if (state?.last_exit === null) return { kind: "present" };
  } catch (error) {
    if (isPaneNotFound(error)) return { kind: "gone" };
  }
  return { kind: "unknown" };
}

/** Inspect only tracked blocks. If any query is inconclusive, skip this sweep. */
export async function listLiveSurfaces(surfaces: Iterable<string>): Promise<Set<string> | null> {
  const ids = [...new Set(surfaces)];
  const states = await Promise.all(ids.map((id) => processState(id)));
  if (states.some((state) => state.kind === "unknown")) return null;
  return new Set(ids.filter((_, i) => states[i].kind === "present"));
}

export interface PollResult {
  reason: "done" | "sentinel" | "error" | "gone";
  exitCode: number;
  errorMessage?: string;
}

function interpretExitSidecar(data: any): PollResult {
  if (data?.type === "error") {
    return { reason: "error", exitCode: 1, errorMessage:
      typeof data.errorMessage === "string" && data.errorMessage.trim()
        ? data.errorMessage : "Subagent exited with stopReason=error (no errorMessage in sidecar)." };
  }
  return { reason: "done", exitCode: 0 };
}

type CompletionFiles = { sessionFile?: string; sentinelFile?: string; statusFile?: string };

export function completionAvailable(files: CompletionFiles): boolean {
  return readCompletion(files, false) !== undefined;
}

function readCompletion(options: CompletionFiles, consume = true): PollResult | undefined {
  if (options.sessionFile) {
    try {
      const path = `${options.sessionFile}.exit`;
      const result = interpretExitSidecar(JSON.parse(readFileSync(path, "utf8")));
      if (consume) {
        try { rmSync(path, { force: true }); } catch {}
      }
      return result;
    } catch {}
  }
  if (options.sentinelFile && existsSync(options.sentinelFile)) return { reason: "sentinel", exitCode: 0 };
  if (options.statusFile) {
    try {
      const code = readFileSync(options.statusFile, "utf8").trim();
      if (/^\d{1,3}$/.test(code) && Number(code) <= 255) return { reason: "sentinel", exitCode: Number(code) };
    } catch {}
  }
}

export const __pollForExitTest__ = { interpretExitSidecar };
export const __surfaceTest__ = {
  setRexRunner(fn: typeof runner, parent: typeof parentOverride = null): void {
    runner = fn;
    parentOverride = fn ? parent ?? (() => undefined) : null;
    ownedSessions.clear();
  },
};

/** Completion is durable; Rex process state detects a killed launcher or a
 * preserved dead terminal. A connection failure is never proof of absence. */
export async function pollForExit(surface: string, signal: AbortSignal, options: {
  interval: number;
  sessionFile?: string;
  sentinelFile?: string;
  statusFile?: string;
  onTick?: (elapsed: number) => void;
}): Promise<PollResult> {
  const start = Date.now();
  let goneTicks = 0;
  for (;;) {
    signal.throwIfAborted();
    const completion = readCompletion(options);
    if (completion) return completion;
    const state = await processState(surface, signal);
    signal.throwIfAborted();
    const lateCompletion = readCompletion(options);
    if (lateCompletion) return lateCompletion;
    if (state.kind === "present" && state.exitCode !== undefined) {
      return { reason: "gone", exitCode: state.exitCode,
        errorMessage: state.exitCode === 127 ? "child process not found (exit 127)" : undefined };
    }
    goneTicks = state.kind === "gone" ? goneTicks + 1 : 0;
    if (goneTicks >= 2) return { reason: "gone", exitCode: -1 };
    options.onTick?.(Math.floor((Date.now() - start) / 1000));
    await delay(options.interval, undefined, { signal });
  }
}
