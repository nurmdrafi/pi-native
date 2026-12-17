import type { ExtensionContext, ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { lstatSync, realpathSync, statSync } from "node:fs";
import { dirname, resolve, basename } from "node:path";

const PREFIX = "Permission Gate (Destructive): ";
const STALE = PREFIX + "the reviewed invocation or target changed; it was not run.";
export class StaleConsentError extends Error {
  constructor() { super(STALE); this.name = "StaleConsentError"; }
}
// Pi 1.10 passes the validated args object to both the hook and executor.
// Carry the one-use assertion on that object only, outside JSON and session
// state. Symbol.for works across isolated extension module loaders.
const dispatchGuard = Symbol.for("pi-native.destructive-dispatch-guard");
export type ShellReview = { command: string; executable?: string };
type Guard = (tool: string, id: string, cwd: string, signal?: AbortSignal, shell?: ShellReview) => void;

export function checkReviewedDispatch(input: object, tool: string, id: string, cwd: string,
                                      signal?: AbortSignal, command?: string, executable?: string): void {
  (input as { [dispatchGuard]?: Guard })[dispatchGuard]?.(tool, id, cwd, signal, command === undefined ? undefined : { command, executable });
}

function identity(path: string, directory = false): { resolved: string; stamp: string } {
  const link = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!link) {
    if (dirname(path) === path) throw new Error("unresolvable path");
    const parent = identity(dirname(path), true);
    const resolved = resolve(parent.resolved, basename(path));
    return { resolved, stamp: JSON.stringify([resolved, parent.stamp, "missing"]) };
  }
  const resolved = realpathSync(path); // a dangling link is not a reviewable target
  const target = statSync(resolved, { bigint: true });
  if (directory && !target.isDirectory()) throw new Error("not a directory");
  return { resolved, stamp: JSON.stringify([
    resolved, String(link.dev), String(link.ino), String(target.dev), String(target.ino),
    ...(!directory ? [String(target.size), String(target.mtimeNs), String(target.ctimeNs)] : []),
  ]) };
}

const escaped = (value: unknown): string => (JSON.stringify(value, null, 2) ?? "undefined")
  .replace(/[^\n\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

function wrapPreview(preview: string, width: number): string[] {
  const columns = Math.max(1, width - 4);
  return preview.split("\n").flatMap(line => {
    const parts: string[] = [];
    for (let start = 0; start < line.length; start += columns) parts.push(line.slice(start, start + columns));
    return parts.length ? parts : [""];
  });
}

function fits(preview: string): boolean {
  const { columns, rows } = process.stdout;
  return columns >= 50 && rows >= 16 && preview.length <= 16_384 &&
    wrapPreview(preview, columns - 2).length + 5 <= rows;
}

export type ConsentMeta = { secondsLeft?: () => number };
export type ConsentPresenter = (ctx: ExtensionContext, preview: string, signal: AbortSignal, meta?: ConsentMeta) => Promise<boolean>;

// Rex surface colors: blue accent frame, dim gray secondary text.
const ACCENT = "\x1b[38;2;77;163;255m";
const DIM = "\x1b[38;2;128;128;128m";
const RST = "\x1b[0m";
const KEYED_LINE = /^(Tool|Triggers|Known targets|Configured shell|Command|Timeout):/;

function formatMMSS(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${String(m).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

// A Rex-style bordered surface rendered inline in the chat flow above the
// editor — the transcript stays visible while the approval is decided:
// ╭─ ⚠ title ─── auto-cancel mm:ss ─╮ with keyed preview rows and a
// two-sided hint row. Only explicitly pressing Y after a full render approves;
// the fits() pre-check in reviewDestructive guarantees the whole preview
// fits the terminal before anything is shown, and resize aborts the dialog.
const showPreview: ConsentPresenter = async (ctx, preview, signal, meta) => {
  if (typeof ctx.ui?.custom !== "function") return false;
  return ctx.ui.custom<boolean>((tui, _theme, keys, done) => {
    let renderedRows = 0;
    let ticker: ReturnType<typeof setInterval> | undefined;
    const cancel = () => { clearInterval(ticker); done(false); };
    if (signal.aborted) cancel();
    else signal.addEventListener("abort", cancel, { once: true });
    if (meta?.secondsLeft) ticker = setInterval(() => tui.requestRender(), 1000);
    const fit = (text: string, columns: number) => {
      const line = truncateToWidth(text, columns);
      return line + " ".repeat(Math.max(0, columns - visibleWidth(line)));
    };
    return {
      render(width) {
        const inner = Math.max(0, width - 2);
        const seconds = meta?.secondsLeft?.();
        const titlePart = "─ ⚠ Allow this destructive invocation? ";
        const infoPart = seconds == null ? "─" : ` auto-cancel ${formatMMSS(seconds)} ─`;
        const topFill = Math.max(0, inner - titlePart.length - infoPart.length);
        const top = `${ACCENT}╭${titlePart}${"─".repeat(topFill)}${infoPart}╮${RST}`;
        const row = (content: string) => `${ACCENT}│${RST}${fit(content, inner)}${ACCENT}│${RST}`;
        const body = wrapPreview(preview, width).map((line, index) => {
          const glyph = index === 0 ? "⚠ " : "  ";
          const styled = KEYED_LINE.test(line)
            ? line.replace(/^([^:]+:)/, `${ACCENT}$1${RST}`)
            : (index === 0 ? line : `${DIM}${line}${RST}`);
          return row(`${glyph}${styled}`);
        });
        const hint = row(` ${ACCENT}Y${RST} run this invocation   ${ACCENT}Esc${RST} cancel `);
        const bottom = `${ACCENT}╰${"─".repeat(inner)}╯${RST}`;
        const lines = [top, ...body, hint, bottom];
        renderedRows = lines.length;
        return lines;
      },
      invalidate() { renderedRows = 0; },
      handleInput(data) {
        if (keys.matches(data, "tui.select.cancel") || data === "\x03") cancel();
        else if ((data === "y" || data === "Y") && !signal.aborted && renderedRows > 0 && fits(preview)) done(true);
      },
      dispose() { clearInterval(ticker); signal.removeEventListener("abort", cancel); },
    };
  }, { blocked: { kind: "permission", message: "Destructive invocation" } });
};

export async function reviewDestructive(
  event: ToolCallEvent, ctx: ExtensionContext, triggers: string[], paths: string[],
  shell?: ShellReview, present: ConsentPresenter = showPreview, onDispatch?: () => void,
): Promise<string | undefined> {
  const unavailable = PREFIX + "this invocation requires an interactive user decision; it was not run.";
  if (process.env.PI_SUBAGENT_NAME)
    return PREFIX + "this invocation is not permitted for subagents; it requires an interactive user decision.";
  if (ctx?.mode !== "tui" || !ctx.hasUI) return unavailable;
  const cwd = ctx.cwd || process.cwd();
  const signal = ctx.signal;
  const input = event.input;
  const { toolName: tool, toolCallId: id } = event;
  const args = JSON.stringify(input);
  let snapshot: () => string;
  let initial: string;
  let preview: string;
  try {
    const targets = [...new Set(paths)].map((path) => ({ path, ...identity(path) }));
    snapshot = () => JSON.stringify([identity(cwd, true).stamp, ...targets.map(({ path }) => identity(path).stamp)]);
    initial = JSON.stringify([identity(cwd, true).stamp, ...targets.map(({ stamp }) => stamp)]);
    preview = [
      `Tool: ${tool}  Cwd: ${escaped(cwd)}`,
      `Triggers: ${escaped([...new Set(triggers)].join("; "))}`,
      `Known targets: ${escaped(targets.length ? targets.map(({ path, resolved }) => path === resolved ? path : `${path} -> ${resolved}`).join("\n") : "none resolved")}`,
      ...(shell === undefined ? [escaped(input)] : [
        ...(shell.executable ? [`Configured shell: ${escaped(shell.executable)}`] : []),
        `Command: ${escaped(shell.command)}`,
        ...("timeout" in input ? [`Timeout: ${escaped(input.timeout)}`] : []),
      ]),
    ].join("\n");
  } catch {
    return PREFIX + "the invocation could not be reviewed safely; it was not run.";
  }
  if (!fits(preview)) return PREFIX + "the complete preview does not fit this terminal; it was not run.";

  const max = 120_000;
  const configured = Number(process.env.PGATE_CONFIRM_TIMEOUT_MS);
  const timeout = configured > 0 ? Math.min(configured, max) : max;
  const dialog = new AbortController();
  const abort = () => dialog.abort();
  const deadline = performance.now() + timeout;
  const timer = setTimeout(abort, timeout);
  signal?.addEventListener("abort", abort, { once: true });
  process.stdout.on("resize", abort);
  if (signal?.aborted) abort();
  try {
    if (dialog.signal.aborted) return unavailable;
    const cancelled = new Promise<false>((done) => dialog.signal.addEventListener("abort", () => done(false), { once: true }));
    const secondsLeft = () => Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    const approved = await Promise.race([
      cancelled,
      present(ctx, preview, dialog.signal, { secondsLeft }),
    ]);
    if (approved !== true || dialog.signal.aborted || performance.now() >= deadline || !fits(preview))
      return PREFIX + "the invocation was not approved; it was not run.";
    const current = () => event.input === input && event.toolName === tool && event.toolCallId === id &&
      (ctx.cwd || process.cwd()) === cwd && JSON.stringify(input) === args && snapshot() === initial;
    if (!current()) return STALE;
    let consumed = false;
    Object.defineProperty(input, dispatchGuard, { value: ((name, callId, runCwd, dispatchSignal, command) => {
      try {
        if (!consumed && name === tool && callId === id && runCwd === cwd && !signal?.aborted &&
            !dispatchSignal?.aborted && command?.command === shell?.command &&
            command?.executable === shell?.executable && current()) {
          onDispatch?.();
          return;
        }
      } catch { /* identity can no longer be established */ }
      finally { consumed = true; }
      throw new StaleConsentError();
    }) satisfies Guard });
  } catch {
    return STALE;
  } finally {
    process.stdout.off("resize", abort);
    signal?.removeEventListener("abort", abort);
    clearTimeout(timer);
    dialog.abort();
  }
}
