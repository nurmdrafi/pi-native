/** H1: non-blocking bash output cap — oversized output is truncated in place
 * (head kept, oversized first line head+tail truncated), the full text spilled
 * to $TMPDIR/pgate-spill (0700/0600), pointer line appended. Zero block turns,
 * zero false positives: the model still gets the head; only the flood is cut. */
import type { ToolResultEventResult } from "@earendil-works/pi-coding-agent";
import { tmpdir } from "os";
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "fs";
import { join } from "path";
import { randomUUID } from "crypto";

import { BASH_CAP_BYTES, BASH_CAP_LINES, BASH_READ_CAPBYTES, BASH_READ_CAPLINES, READ_BROAD_BYTES, READ_BROAD_LINES } from "../bounds.gen.ts";
import { countTextLines } from "./read-coverage.ts";
import { shellRecoveryLine } from "./shell-recovery.ts";

/** cap ceiling — whichever is hit first (2026-10-11 user feedback: 40 lines /
 * 2 KB — most terminal output is noise while a task runs; the spill pointer
 * keeps the full output reachable. Was 100 lines / 4 KB (2026-10-08).) */
const CAP_LINES = BASH_CAP_LINES;
const CAP_BYTES = BASH_CAP_BYTES;

/**
 * True when a result was already compressed by the native Rust engine
 * (superbash `compress.rs`) to the model-visible budget. Signals: the additive
 * `compression` metadata the extension forwards into `details`, or the Rust
 * omission marker in the text. When true the gate must NOT run H1 — re-truncating
 * would cut off the diagnostic lines the engine deliberately rescued.
 */
/**
 * The gate's own synthesized block text carries a family prefix. Detecting it
 * on a tool_result lets the gate skip work on results it just produced itself
 * (re-capping a block, re-reading a refusal), so this stays next to the other
 * result-inspection helpers.
 */
const BLOCK_FAMILY_RE =
  /^(Token Economy|Anchor Guard|Commitlint|Permission Gate|Toolchain|Search|Portability)[^:]*/;
export function blockFamilyOf(event: {
  isError?: boolean;
  content?: unknown[];
}): string | undefined {
  if (!event.isError) return undefined;
  const txt = (event.content as { text?: unknown }[] | undefined)?.[0]?.text;
  const m = typeof txt === "string" ? BLOCK_FAMILY_RE.exec(txt) : null;
  return m ? m[0] : undefined;
}

/**
 * Collapse the gate's own synthesized block text, so a tool_result that IS a
 * block is never re-capped into a second-generation message.
 */
export function isRustCompressed(event: {
  content?: unknown[];
  details?: unknown;
}): boolean {
  const details = event.details as { compression?: unknown } | undefined;
  if (details?.compression) return true;
  const text = (event.content ?? [])
    .filter((b) => (b as { type?: unknown })?.type === "text")
    .map((b) => String((b as { text?: unknown })?.text ?? ""))
    .join("\n");
  return /\.\.\. omitted |\.\.\. repeated /.test(text);
}

/** H1b read cap (2026-10-21): reads had NO post-cap — superbash/bash get H1's
 * 40/2KB, but a `piread`/`read` window rode straight into context (session
 * audit: piread median 1.6KB, p90 8.5KB, max 40KB; the pre-cap pidx incident
 * dumped 1.16M chars). 40 lines is too small for a code read, so the read cap
 * is looser than H1 but still bounded: 300 lines / 8KB, spill pointer kept. */
const CAP_READ_LINES = BASH_READ_CAPLINES;
const CAP_READ_BYTES = BASH_READ_CAPBYTES;

type ResultBlocks = NonNullable<ToolResultEventResult["content"]>;
interface Budget { bytes: number; lines: number }
type BudgetResult = {
  content: ResultBlocks;
  details?: unknown;
  structuredContent?: ToolResultEventResult["structuredContent"];
  input?: Record<string, unknown>;
  isError?: boolean;
};

export function resultBudget(event: { toolName: string; details?: unknown }): Budget | undefined {
  if (event.toolName === "bash" || event.toolName === "superbash")
    return { bytes: CAP_BYTES, lines: CAP_LINES };
  if (event.toolName !== "piread" && event.toolName !== "read") return;
  if (event.details && Object.hasOwn(event.details, "broadRead"))
    return { bytes: READ_BROAD_BYTES, lines: READ_BROAD_LINES };
  return { bytes: CAP_READ_BYTES, lines: CAP_READ_LINES };
}

export function resultText(content: ResultBlocks): string {
  return content.flatMap((block) => block.type === "text" ? [block.text] : []).join("\n");
}

function fits(text: string, budget: Budget): boolean {
  return Buffer.byteLength(text) <= budget.bytes && text.split("\n").length <= budget.lines;
}

/** Append from the last text block so notices join its lines instead of
 * costing a separator line. Structured content is unchanged, so Pi's image
 * projection still accepts it unless an image uses the last text slot. */
export function admitResultNotice(event: BudgetResult, note: string, budget: Budget): ToolResultEventResult | undefined {
  const content: ResultBlocks = [...event.content];
  const last = content.at(-1);
  if (last?.type === "text") content[content.length - 1] = { type: "text", text: `${last.text}\n${note}` };
  else content.push({ type: "text", text: note });
  if (fits(resultText(content), budget)) return { content, structuredContent: event.structuredContent };
}

export function spillResult(full: string, acceptPath?: (path: string) => boolean): string | undefined {
  try {
    const dir = join(tmpdir(), "pgate-spill");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const stat = lstatSync(dir);
    if (!stat.isDirectory() || (stat.mode & 0o077) !== 0 || (process.getuid && stat.uid !== process.getuid())) return;
    const path = join(dir, `budget-${randomUUID()}.txt`);
    if (/[\r\n]/.test(path) || (acceptPath && !acceptPath(path))) return;
    writeFileSync(path, full, { flag: "wx", mode: 0o600 });
    try {
      const cutoff = Date.now() - 24 * 60 * 60_000;
      let pruned = 0;
      for (const file of readdirSync(dir)) {
        if (pruned >= 50) break;
        if (!/^budget-[\da-f-]+\.txt$/.test(file)) continue;
        const old = join(dir, file);
        if (lstatSync(old).mtimeMs < cutoff) { unlinkSync(old); pruned++; }
      }
    } catch { /* best-effort hygiene */ }
    return path;
  } catch { /* use the in-band recovery instructions */ }
}

function takeBytes(text: string, bytes: number): string {
  const result: string[] = [];
  for (const char of text) {
    bytes -= Buffer.byteLength(char);
    if (bytes < 0) break;
    result.push(char);
  }
  return result.join("");
}

/** Fit the result body before any gate ledger uses it. Native windows that
 * fit are untouched. For oversized legacy native failures keep the diagnostic
 * tail and exit marker. The returned count excludes previews and footers. */
export function boundResultBody(event: BudgetResult, budget: Budget, read: boolean) {
  const full = resultText(event.content);
  if (fits(full, budget)) return;
  const source = full.split("\n");
  const details = event.details as { compression?: unknown; compaction?: unknown; locate?: unknown; broadRead?: unknown; truncation?: { firstLineExceedsLimit?: boolean }; fullOutputPath?: unknown } | undefined;
  const start = Number.isSafeInteger(event.input?.offset) && Number(event.input?.offset) > 0 ? Number(event.input?.offset) : 1;
  const plainRead = read && !event.isError && !details?.compaction && !details?.locate && !details?.broadRead && !details?.truncation?.firstLineExceedsLimit;
  const sourceLines = plainRead ? countTextLines(event.content).lines : 0;
  const nativeTail = !read && !!details?.compression && event.isError;
  const exit = !read && event.isError ? /(?:^|\n)(Command exited with code -?\d+)\s*$/.exec(full)?.[1] : undefined;
  const body = exit ? source.slice(0, source.lastIndexOf(exit)) : source;
  if (exit && body.at(-1) === "") body.pop();
  const nativeSpill = details?.fullOutputPath;
  const existing = typeof nativeSpill === "string" && !/[\r\n]/.test(nativeSpill) ? nativeSpill : undefined;
  const spill = existing ?? spillResult(full);
  const recoveryPath = spill && Buffer.byteLength(spill) <= 256 ? spill : undefined;
  // Keep the original artifact, not a second copy of the shortened preview.
  // Remove its old in-band receipt before picking diagnostic lines.
  if (!read && existing) {
    const oldReceipt = shellRecoveryLine(body, existing);
    if (oldReceipt >= 0) body.splice(oldReceipt, 1);
    if (body.at(-1) === "") body.pop();
  }
  function footer(kept: number) {
    const next = start + (plainRead ? Math.min(kept, sourceLines) : 0);
    // A fused hits result has no next offset to resume from, so a sequential
    // read remedy would misdirect it.
    if (!read) {
      const recovery = recoveryPath
        ? "search the saved output for a specific diagnostic. Full output: " + recoveryPath
        : "full output unavailable in this result; check effects before retrying";
      return "… [output capped: " + recovery + "]" + (exit ? "\n" + exit : "");
    }
    const remedy = details?.locate
        ? "narrow hits with offset/limit=null, or switch to an offset/limit window with hits=null"
        : `piread the original path with offset=${next} and limit=${kept && plainRead ? 20 : 1}; use byte slices for a single oversized line`;
    return `… [${read ? "read" : "output"} capped: ${remedy}${spill && Buffer.byteLength(spill) <= 256 ? `; spill: ${spill}` : ""}]${exit ? `\n${exit}` : ""}`;
  }
  const kept: string[] = [];
  let used = 0;
  const scan = nativeTail ? body.slice().reverse() : body;
  for (const line of scan) {
    const nextBytes = used + Buffer.byteLength(line) + 1;
    const note = footer(kept.length + 1);
    if (nextBytes + Buffer.byteLength(note) > budget.bytes || kept.length + 1 + note.split("\n").length > budget.lines) break;
    kept.push(line);
    used = nextBytes;
  }
  const prefixLines = nativeTail ? 0 : kept.length;
  const note = footer(prefixLines);
  if (nativeTail) kept.reverse();
  if (!kept.length && scan[0]) {
    const marker = " … [line clipped]";
    const bytes = budget.bytes - Buffer.byteLength(note + marker) - 1;
    if (bytes > 0) kept.push(takeBytes(scan[0], bytes) + marker);
  }
  const content: ResultBlocks = event.content.filter((block) => block.type !== "text");
  content.push({ type: "text", text: [...kept, note].join("\n") });
  return {
    content, structuredContent: event.structuredContent,
    prefixLines: Math.min(prefixLines, read ? sourceLines : prefixLines),
    ...(read || !recoveryPath ? {} : { recoveryPath }),
  };
}

/**
 * Replaces the deleted blocking viewing/dump rules (R2 viewing first;
 * R5/R6/R7/R8/verbose retire next): oversized bash output is truncated in
 * place — head kept, full output spilled to a tmp file, pointer line
 * appended. Applied via the tool_result RETURN value ({content, …}), which
 * the runner overlays onto what the model sees (emitToolResult; replacing
 * content without structuredContent drops it, so structuredContent is
 * passed through when present). Zero block turns, zero false positives: a
 * command the model legitimately needs still delivers its head; only the
 * flood is cut.
 */
/** Lines of a bash result the model actually sees — the view-credit path
 * must never certify capped-off lines. Mirrors capBashOutput's kept-loop
 * (head-only; the byte budget bites first for wide lines). */
export function visibleLineCount(text: string): number {
  if (!text) return 0;
  const lines = text.split("\n");
  if (lines.length <= CAP_LINES && Buffer.byteLength(text, "utf8") <= CAP_BYTES)
    return lines.length;
  let kept = 0;
  let bytes = 0;
  for (const l of lines) {
    if (kept >= CAP_LINES) break;
    const b = Buffer.byteLength(l, "utf8") + 1;
    if (bytes + b > CAP_BYTES) break;
    kept++;
    bytes += b;
  }
  return kept;
}

export function capBashOutput(event: {
  toolCallId: string;
  content?: unknown[];
  structuredContent?: unknown;
  details?: unknown;
}): ToolResultEventResult | undefined {
  const blocks = event.content ?? [];
  const texts: string[] = [];
  for (const b of blocks)
    if ((b as { type?: unknown })?.type === "text")
      texts.push(String((b as { text?: unknown })?.text ?? ""));
  if (texts.length === 0) return;
  const full = texts.join("\n");
  const lines = full.split("\n");
  // 2026-10-11: count UTF-8 bytes, not UTF-16 code units — multibyte output
  // measured ~2x smaller before, so non-ASCII floods under-capped
  if (lines.length <= CAP_LINES && Buffer.byteLength(full, "utf8") <= CAP_BYTES)
    return;
  const details = event.details as { fullOutputPath?: unknown } | undefined;
  const reported = details?.fullOutputPath;
  let recovery = typeof reported === "string" && reported && !/[\r\n]/.test(reported) ? reported : undefined;
  if (recovery) {
    const receipt = shellRecoveryLine(lines, recovery);
    if (receipt >= 0) lines.splice(receipt, 1);
  }
  const kept: string[] = [];
  let bytes = 0;
  for (const l of lines) {
    if (kept.length >= CAP_LINES) break;
    const b = Buffer.byteLength(l, "utf8") + 1;
    if (bytes + b > CAP_BYTES) {
      // 2026-10-11: a first line larger than the whole budget used to
      // leave kept=[] — the model saw only the note. Truncate that line
      // head+tail so a long failure-summary line still carries its ends.
      if (kept.length === 0 && l) {
        const buf = Buffer.from(l, "utf8");
        const half = Math.max(64, Math.floor((CAP_BYTES - 64) / 2));
        kept.push(
          `${buf.subarray(0, half).toString("utf8")} … [line truncated: ${buf.length} B] … ${buf.subarray(Math.max(half, buf.length - half)).toString("utf8")}`,
        );
      }
      break;
    }
    kept.push(l);
    bytes += b;
  }
  if (!recovery) {
    try {
      // 2026-10-11: toolCallId is foreign text — sanitize it for the spill
      // filename (path traversal), and create dir/file 0700/0600 (spills
      // hold command output)
      const safeId = String(event.toolCallId).replace(/[^A-Za-z0-9._-]/g, "_");
      const spillDir = join(tmpdir(), "pgate-spill");
      const spill = join(spillDir, `${safeId}.txt`);
      mkdirSync(spillDir, { recursive: true, mode: 0o700 });
      writeFileSync(spill, full, { mode: 0o600 });
      // hygiene (2026-10-08): long-lived sessions accumulate spills — prune
      // entries older than 24h, bounded to 50 unlinks per cap so latency stays
      // flat; best-effort, never blocks the result path
      try {
        const cutoff = Date.now() - 24 * 60 * 60_000;
        let pruned = 0;
        for (const f of readdirSync(spillDir)) {
          if (pruned >= 50) break;
          const p = join(spillDir, f);
          const s = statSync(p);
          if (s.isFile() && s.mtimeMs < cutoff) {
            unlinkSync(p);
            pruned++;
          }
        }
      } catch {
        // pruning is hygiene only
      }
      recovery = spill;
    } catch { /* artifact creation is best-effort */ }
  }
  const hint = recovery && Buffer.byteLength(recovery) <= 256
    ? "search the saved output for a specific diagnostic. Full output: " + recovery
    : "full output unavailable in this result; check effects before retrying";
  const note = "… [output capped: kept " + kept.length + "/" + lines.length + " lines; " + hint + "]";
  const content: ToolResultEventResult["content"] = blocks.filter(
    (b) => (b as { type?: unknown })?.type !== "text",
  ) as NonNullable<ToolResultEventResult["content"]>;
  content.push({ type: "text", text: `${kept.join("\n")}\n${note}` });
  const out: ToolResultEventResult = { content };
  if (recovery && Buffer.byteLength(recovery) <= 256)
    out.details = { ...details, fullOutputPath: recovery };
  if (event.structuredContent !== undefined)
    out.structuredContent =
      event.structuredContent as ToolResultEventResult["structuredContent"];
  return out;
}

/**
 * H1b: non-blocking cap for read results (piread and the built-in `read`).
 * Mirrors capBashOutput with a looser ceiling (300 lines / 8KB) so a normal
 * code window still lands whole while a flood is cut and spilled. Returns
 * undefined when the result is already within budget or carries no text, so
 * the caller overlays nothing.
 */
export function capReadOutput(event: {
  toolCallId: string;
  content?: unknown[];
  structuredContent?: unknown;
}): ToolResultEventResult | undefined {
  const blocks = event.content ?? [];
  const texts: string[] = [];
  for (const b of blocks)
    if ((b as { type?: unknown })?.type === "text")
      texts.push(String((b as { text?: unknown })?.text ?? ""));
  if (texts.length === 0) return;
  const full = texts.join("\n");
  const lines = full.split("\n");
  if (
    lines.length <= CAP_READ_LINES &&
    Buffer.byteLength(full, "utf8") <= CAP_READ_BYTES
  )
    return;
  const kept: string[] = [];
  let bytes = 0;
  for (const l of lines) {
    if (kept.length >= CAP_READ_LINES) break;
    const b = Buffer.byteLength(l, "utf8") + 1;
    if (bytes + b > CAP_READ_BYTES) {
      if (kept.length === 0 && l) {
        const buf = Buffer.from(l, "utf8");
        const half = Math.max(64, Math.floor((CAP_READ_BYTES - 64) / 2));
        kept.push(
          `${buf.subarray(0, half).toString("utf8")} … [line truncated: ${buf.length} B] … ${buf.subarray(Math.max(half, buf.length - half)).toString("utf8")}`,
        );
      }
      break;
    }
    kept.push(l);
    bytes += b;
  }
  let note = `… [read capped: kept ${kept.length}/${lines.length} lines]`;
  try {
    const safeId = String(event.toolCallId).replace(/[^A-Za-z0-9._-]/g, "_");
    const spillDir = join(tmpdir(), "pgate-spill");
    const spill = join(spillDir, `${safeId}.txt`);
    mkdirSync(spillDir, { recursive: true, mode: 0o700 });
    writeFileSync(spill, full, { mode: 0o600 });
    try {
      const cutoff = Date.now() - 24 * 60 * 60_000;
      let pruned = 0;
      for (const f of readdirSync(spillDir)) {
        if (pruned >= 50) break;
        const p = join(spillDir, f);
        const s = statSync(p);
        if (s.isFile() && s.mtimeMs < cutoff) {
          unlinkSync(p);
          pruned++;
        }
      }
    } catch {
      // pruning is hygiene only
    }
    note = `… [read capped: kept ${kept.length}/${lines.length} lines — full text in ${spill}; read it with offset/limit if needed]`;
  } catch {
    // spill is best-effort; truncation alone still caps the flood
  }
  const content: ToolResultEventResult["content"] = blocks.filter(
    (b) => (b as { type?: unknown })?.type !== "text",
  ) as NonNullable<ToolResultEventResult["content"]>;
  content.push({ type: "text", text: `${kept.join("\n")}\n${note}` });
  const out: ToolResultEventResult = { content };
  if (event.structuredContent !== undefined)
    out.structuredContent =
      event.structuredContent as ToolResultEventResult["structuredContent"];
  return out;
}
