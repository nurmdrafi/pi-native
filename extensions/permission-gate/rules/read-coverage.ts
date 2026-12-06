/** Read-coverage model (R1): per absolute path, the union of line spans whose
 * content this session has already put in context. A read is blocked only when
 * its requested window is FULLY covered; partial overlap passes. Freshness is
 * stat-based (mtime+size) — external changes are caught by stat, not guessed
 * from bash command text. */
import { homedir } from "os";
import { readFile, stat } from "fs/promises";
import { createHash } from "crypto";
import { join, resolve } from "path";
import { fileURLToPath } from "url";

/** edited line span, 1-based inclusive, post-application */
export interface LineSpan {
  start: number;
  end: number;
}

export type CoverKind = "read" | "edit" | "write" | "inject";

/** a coverage entry: certified span union + the stat/hash the content was
 * certified against (S5 M3: hash closes the same-stat drift tail) */
export interface CoverageEntry {
  spans: LineSpan[];
  kind: CoverKind;
  stat?: { mtimeMs: number; size: number };
  hash?: string;
  /** Compaction gaps (C3): elided line ranges behind `spans`. Diagnostic —
   * drives the Anchor Guard's sanctioned-remedy wording, never a
   * certification decision. Dropped when an edit shifts line numbers. */
  gaps?: LineSpan[];
}

/** sha256 of content, truncated to 16 hex — S5 M3 chain token. Mutation
 * points only (never the read hot path — spec §5.3), so 16 hex (64 bits)
 * makes an accidental collision impossible for any real adversary. */
export function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

/** hash of file content, undefined when missing/unreadable or above the
 * 1 MiB cap (hashing multi-MB files on a mutation boundary costs more than
 * the same-stat tail it closes — stat-only there, spec §5.3). Hashes the
 * SAME normalized view anchor-guard validates against (toLF mirror + BOM
 * strip) so a stored hash never false-blocks a CRLF file. */
export const HASH_CAP_BYTES = 1024 * 1024;
export async function hashFile(
  key: string,
): Promise<string | undefined> {
  try {
    const s = await stat(key);
    if (s.size > HASH_CAP_BYTES) return undefined;
    const raw = await readFile(key, "utf8");
    return hashText(
      raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/^\uFEFF/, ""),
    );
  } catch {
    return undefined;
  }
}

/** absolute map key mirroring pi's own tool path resolution (utils/paths.js:
 * expandPath/resolveToCwd): unicode-space fold, leading-@ strip, ~ and file://
 * expansion, then resolve against the handler ctx cwd (falling back to
 * process.cwd()). 2026-10-11: the old plain resolve() keyed @-prefixed and ~
 * paths differently from the tool's own resolution — mismatches fail open
 * (snapshot/coverage lookups simply miss), never mis-blocking. */
const UNICODE_SPACES = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;
export function normPath(p: unknown, cwd?: string): string {
  let s = String(p ?? "");
  if (!s) return "";
  s = s.replace(UNICODE_SPACES, " ");
  if (s.startsWith("@")) s = s.slice(1);
  if (s === "~") return homedir();
  if (s.startsWith("~/")) s = join(homedir(), s.slice(2));
  if (/^file:\/\//.test(s)) {
    try {
      s = fileURLToPath(s);
    } catch {
      /* malformed URL — fall through and resolve the raw text */
    }
  }
  return resolve(cwd ?? process.cwd(), s);
}

/** snapshot {mtimeMs,size} for freshness (ChatCLI/Crush-style staleness — 2026-10-06) */
export async function snapshot(
  key: string,
): Promise<{ mtimeMs: number; size: number } | undefined> {
  try {
    const s = await stat(key);
    return { mtimeMs: s.mtimeMs, size: s.size };
  } catch {
    return undefined;
  }
}

/** add a certified span to a path's union (sorted, overlap/adjacency-merged) */
export function certify(
  coverage: Map<string, CoverageEntry>,
  key: string,
  span: LineSpan,
  kind: CoverKind,
  statSnap?: { mtimeMs: number; size: number },
  hash?: string,
): void {
  const spans = [...(coverage.get(key)?.spans ?? []), span].sort(
    (a, b) => a.start - b.start,
  );
  const merged: LineSpan[] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s.start <= last.end + 1)
      last.end = last.end > s.end ? last.end : s.end;
    else merged.push({ ...s });
  }
  coverage.set(key, {
    spans: merged,
    kind,
    stat: statSnap ?? coverage.get(key)?.stat,
    hash: hash ?? coverage.get(key)?.hash,
    gaps: coverage.get(key)?.gaps,
  });
}

/** Record a read's compaction gaps on its coverage entry (C3). Diagnostic
 * only — consumed for the Anchor Guard's sanctioned-remedy wording, never
 * for a certification decision. Merges into the existing gap union. */
export function recordGaps(
  coverage: Map<string, CoverageEntry>,
  key: string,
  newGaps: LineSpan[],
): void {
  if (newGaps.length === 0) return;
  const entry = coverage.get(key);
  if (!entry) return;
  const sorted = [...(entry.gaps ?? []), ...newGaps].sort(
    (a, b) => a.start - b.start,
  );
  const merged: LineSpan[] = [];
  for (const g of sorted) {
    const last = merged[merged.length - 1];
    if (last && g.start <= last.end + 1)
      last.end = last.end > g.end ? last.end : g.end;
    else merged.push({ ...g });
  }
  entry.gaps = merged;
}

/** Fused locate+read certification (structured locate path): validate a
 * piread `details.locate` payload and reduce it to the exact spans the tool
 * rendered plus the unread complement over totalLines — the same
 * window-complement math the fused ledger records. A fused result's rendered
 * text mixes window headers and hit markers, so line counting can never
 * recover the true coverage. Undefined when malformed: the caller then
 * certifies nothing rather than guess. */
export function locateReadCoverage(
  locate: unknown,
): { spans: LineSpan[]; gaps: LineSpan[] } | undefined {
  if (typeof locate !== "object" || locate === null) return undefined;
  const { windows, totalLines } = locate as {
    windows?: unknown;
    totalLines?: unknown;
  };
  if (
    typeof totalLines !== "number" ||
    !Number.isInteger(totalLines) ||
    totalLines < 1
  )
    return undefined;
  if (!Array.isArray(windows)) return undefined;
  const spans: LineSpan[] = [];
  for (const w of windows) {
    if (!Array.isArray(w) || w.length !== 2) return undefined;
    const [a, b] = w as [unknown, unknown];
    if (
      typeof a !== "number" ||
      typeof b !== "number" ||
      !Number.isInteger(a) ||
      !Number.isInteger(b) ||
      a < 1 ||
      b < a
    )
      return undefined;
    // a window past EOF cannot have rendered — clamp so the complement
    // stays inside the file
    spans.push({ start: a, end: b > totalLines ? totalLines : b });
  }
  const merged: LineSpan[] = [];
  for (const s of [...spans].sort((x, y) => x.start - y.start)) {
    const last = merged[merged.length - 1];
    if (last && s.start <= last.end + 1)
      last.end = s.end > last.end ? s.end : last.end;
    else merged.push({ ...s });
  }
  const gaps: LineSpan[] = [];
  let next = 1;
  for (const s of merged) {
    if (s.start > next) gaps.push({ start: next, end: s.start - 1 });
    next = s.end + 1;
  }
  if (next <= totalLines) gaps.push({ start: next, end: totalLines });
  return { spans: merged, gaps };
}

/** View-command span credit (2026-10-29, Claude Code parity): the printed
 * lines of a single-file view command in a bash result enter context like a
 * read window, so they certify spans. Only shapes whose output maps 1:1
 * onto file lines parse: ONE segment (no pipes/redirects/compounds — a
 * `cat f | wc -l` result is wc's output, not the file's bytes), ONE file
 * operand (multi-file views interleave headers), numeric ranges only.
 * `to` is the REQUESTED bound (head -n K / sed N,M / cat); the result-time
 * credit clamps it to the lines actually visible after the H1 cap.
 * `last` (tail -n K) maps through the file's current line count. */
export interface ViewCommand {
  path: string;
  from: number;
  to: number;
  last?: number;
  /** outline --show: from/to are placeholders — the span comes from the
   * result's first line ("start-end kind name"), credited at result time. */
  headerSpan?: boolean;
}
export function viewCommandOf(
  cmd: string,
  cwd: string | undefined,
  norm: (p: unknown, cwd?: string) => string,
  exists: (p: string) => boolean,
): ViewCommand | undefined {
  if (cmd.includes("|") || /[<>;`]|\$\(/.test(cmd)) return undefined;
  const toks: string[] = [];
  for (const raw of cmd.trim().split(/\s+/)) {
    let t = raw;
    if (
      ((t.startsWith("'") && t.endsWith("'")) ||
        (t.startsWith('"') && t.endsWith('"'))) &&
      t.length > 1
    )
      t = t.slice(1, -1);
    toks.push(t);
  }
  const [head, ...rest] = toks;
  const operands: string[] = [];
  let n: number | undefined; // head/tail count
  let plus: number | undefined; // tail -n +N (from line N)
  let quiet = false; // sed -n
  // outline --show <file> <symbol>: the span lives in the result header, not
  // the command shape (headerSpan). Index mode (outline <file>) prints no
  // file lines and credits nothing.
  if (head === "outline") {
    if (rest[0] !== "--show" || rest.length !== 3) return undefined;
    const oPath = norm(rest[1]!, cwd);
    if (!exists(oPath)) return undefined;
    return { path: oPath, from: 1, to: Infinity, headerSpan: true };
  }
  for (let i = 0; i < rest.length; i++) {
    const t = rest[i]!;
    if (!t.startsWith("-")) {
      operands.push(t);
      continue;
    }
    if (t === "-n" && (head === "head" || head === "tail")) {
      const v = rest[++i];
      if (/^\d+$/.test(v ?? "")) n = Number(v);
      else if (v !== undefined && v.startsWith("+") && /^\d+$/.test(v.slice(1)))
        plus = Number(v.slice(1));
      else return undefined;
    } else if (/^-\d+$/.test(t)) n = Number(t.slice(1));
    else if (t === "-n" && head === "sed") quiet = true;
    else return undefined; // any other flag: unmappable (or a mutator like sed -i)
  }
  const file =
    head === "sed"
      ? operands.length === 2 && /^(\d+)(?:,(\d+))?p$/.test(operands[0]!)
        ? operands[1]
        : undefined
      : operands.length === 1
        ? operands[0]
        : undefined;
  if (!file) return undefined;
  const path = norm(file, cwd);
  if (!exists(path)) return undefined;
  if (head === "head") return { path, from: 1, to: n ?? 10 };
  if (head === "tail")
    return plus !== undefined
      ? { path, from: plus, to: Infinity }
      : { path, from: 0, to: Infinity, last: n ?? 10 };
  if (head === "cat") return { path, from: 1, to: Infinity };
  if (head === "sed" && quiet) {
    const m = /^(\d+)(?:,(\d+))?p$/.exec(operands[0]!);
    if (!m) return undefined;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    return b < a ? undefined : { path, from: a, to: b };
  }
  return undefined;
}

/** 1-based line count of a file's current content; undefined when missing,
 * unreadable, or above the hash cap (mapping a tail through a multi-MB
 * read costs more than the re-read it saves). */
export async function countFileLines(
  key: string,
): Promise<number | undefined> {
  try {
    const s = await stat(key);
    if (s.size > HASH_CAP_BYTES) return undefined;
    const raw = await readFile(key, "utf8");
    if (!raw) return 0;
    return raw.split("\n").length - (raw.endsWith("\n") ? 1 : 0);
  } catch {
    return undefined;
  }
}

/** true when [win.start, win.end] lies entirely inside the span union */
export function coversAll(spans: LineSpan[], win: LineSpan): boolean {
  let pos = win.start;
  for (const s of spans) {
    if (s.end < pos) continue;
    if (s.start > pos) return false;
    if (s.end === Infinity || (pos = s.end + 1) > win.end) return true;
  }
  return false;
}

/** Count how many lines of [win.start, win.end] are inside the span union.
 * R1x (reReadConsume, 2026-10-26 revival): the overlap fraction decides the
 * partial-re-read note/block — R1's coversAll is the 100% special case. */
export function overlapLines(spans: LineSpan[], win: LineSpan): number {
  let n = 0;
  for (const s of spans) {
    const lo = Math.max(s.start, win.start);
    const hi = Math.min(s.end, win.end);
    if (hi >= lo) n += (hi === Infinity ? win.end : hi) - lo + 1;
  }
  return n;
}

/** one edit region of an edit call, in ORIGINAL 1-based line coordinates:
 * the matched `oldText` span [start, end] and its line-count delta. */
export interface EditRegion {
  start: number;
  end: number;
  delta: number;
}

/**
 * Re-map certified spans after a successful edit call.
 *
 * With `regions` (per-edit original spans + deltas, the exact-anchor edit
 * path): every span rebases by the cumulative delta of the regions ABOVE it
 * only, and a span straddling a region SPLITS — the unchanged head keeps
 * its original line numbers, the tail below the region shifts. Nothing
 * still byte-identical in context is dropped (backlog §8, 2026-10-18: the
 * old wholesale straddler drop wiped a write's [1,∞] on the first edit and
 * false-blocked later edits on lines the session itself had put in context;
 * a single total delta also over-shifted spans between a multi-edit call's
 * regions).
 *
 * Legacy path (no `regions`, e.g. a write result): spans at/below
 * firstEditedLine shift by the one `delta`; straddlers drop; no
 * firstEditedLine at all (full rewrite) drops everything.
 */
export function shiftSpansForEdit(
  spans: LineSpan[],
  firstEditedLine: number | undefined,
  delta: number,
  regions?: EditRegion[],
): LineSpan[] {
  if (regions === undefined || regions.length === 0) {
    const out: LineSpan[] = [];
    for (const s of spans) {
      if (firstEditedLine === undefined) continue; // full rewrite: nothing survives
      if (s.end < firstEditedLine) out.push(s);
      else if (s.start >= firstEditedLine)
        out.push({ ...s, start: s.start + delta, end: s.end + delta });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  const sortedRegions = [...regions].sort((a, b) => a.start - b.start);
  const out: LineSpan[] = [];
  for (const s of spans) {
    let curStart = s.start;
    let shift = 0; // cumulative delta of the regions above the remainder
    for (const r of sortedRegions) {
      if (r.end < curStart) {
        shift += r.delta; // region entirely above the remaining span
      } else if (r.start > s.end) {
        break; // region below — every later region is further below
      } else {
        // region overlaps the remaining span: emit the unchanged head,
        // skip the changed lines, continue with the tail
        if (r.start > curStart)
          out.push({ start: curStart + shift, end: r.start - 1 + shift });
        curStart = r.end + 1;
        shift += r.delta;
        if (curStart > s.end) break;
      }
    }
    if (curStart <= s.end)
      out.push({ start: curStart + shift, end: s.end + shift });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** text of a tool_result's text blocks, joined like countTextLines */
function blocksToText(content: unknown[]): string {
  return content
    .filter((b) => (b as { type?: unknown })?.type === "text")
    .map((b) => String((b as { text?: unknown })?.text ?? ""))
    .join("\n");
}

/** strip the read tool's trailing truncation note ("[N more lines in file…]"
 * or "[Showing lines A-B of N…]") and the blank separator line before it —
 * the note is separated by "\n\n", so without this every windowed read
 * would over-certify one line past its real content */
function stripTailNotice(lines: string[]): { lines: string[]; truncated: boolean } {
  const last = lines[lines.length - 1] ?? "";
  if (
    /^\[\d+ more lines? in file\./.test(last) ||
    /^\[Showing lines /.test(last)
  ) {
    lines.pop();
    if (lines[lines.length - 1] === "") lines.pop();
    return { lines, truncated: true };
  }
  return { lines, truncated: false };
}

/** fallback line count from text blocks when details.truncation is absent */
export function countTextLines(content: unknown[]): {
  lines: number;
  truncated: boolean;
} {
  const text = blocksToText(content);
  if (!text) return { lines: 0, truncated: false };
  // (piread no longer appends a "[piread native]" marker line: the rung is now
  // carried on details.via, which never enters content, so line numbering here
  // matches the built-in read directly.)
  const stripped = stripTailNotice(text.split("\n"));
  return { lines: stripped.lines.length, truncated: stripped.truncated };
}

/** Coverage for the finalized text body. Stored before optional notices are
 * appended so replay does not mistake a notice or cap footer for file text. */
export function finalReadVisibility(
  content: unknown[],
  details: {
    truncation?: { outputLines?: number; truncated?: boolean; firstLineExceedsLimit?: boolean; lastLinePartial?: boolean };
    compaction?: { partial?: boolean; omissions?: CompactionOmission[] };
  } | undefined,
  win: LineSpan,
  retainedPrefix?: number,
): { windows: [number, number][]; complete: boolean } {
  const text = blocksToText(content);
  const trunc = details?.truncation;
  const compact = details?.compaction;
  const none = { windows: [], complete: false };
  if (!text || trunc?.firstLineExceedsLimit || compact?.partial) return none;
  if (compact) {
    if (retainedPrefix !== undefined || !compact.omissions?.length || text.includes("\ufffd")) return none;
    const end = typeof trunc?.outputLines === "number" && trunc.outputLines > 0
      ? Math.min(win.end, win.start + trunc.outputLines - 1 - Number(trunc.lastLinePartial === true))
      : win.end;
    const rendered = renderedCoverageFromBlocks(content, win.start, compact.omissions, end);
    if (!rendered) return none;
    return { windows: rendered.spans.filter((s) => s.end <= end).map((s) => [s.start, s.end]), complete: false };
  }
  const counted = countTextLines(content);
  let n = Math.max(0, Math.min(
    (trunc?.outputLines ?? counted.lines) - Number(trunc?.lastLinePartial === true),
    counted.lines,
    win.end - win.start + 1,
  ));
  const lossy = text.split("\n").findIndex((line) => line.includes("\ufffd"));
  if (lossy >= 0) n = Math.min(n, lossy);
  const written = Math.min(n, retainedPrefix ?? n);
  return {
    windows: written > 0 ? [[win.start, win.start + written - 1]] : [],
    complete: written > 0 && written === counted.lines && win.start === 1 && win.end === Infinity &&
      retainedPrefix === undefined && !trunc?.truncated && !counted.truncated,
  };
}

export function finalReadCoverage(value: unknown, win: LineSpan): LineSpan[] {
  if (!value || typeof value !== "object") return [];
  const { windows, complete } = value as { windows?: unknown; complete?: unknown };
  if (!Array.isArray(windows) || typeof complete !== "boolean") return [];
  let last = win.start - 1;
  const spans: LineSpan[] = [];
  for (const pair of windows) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isSafeInteger) ||
      pair[0] <= last || pair[1] < pair[0] || pair[1] > win.end) return [];
    spans.push({ start: pair[0], end: pair[1] });
    last = pair[1];
  }
  if (complete) {
    if (win.start !== 1 || win.end !== Infinity || spans.length !== 1 || spans[0].start !== 1) return [];
    return [{ start: 1, end: Infinity }];
  }
  return spans;
}

/** Omission marker emitted by piread's head-tail compaction (compress.rs):
 * "[... omitted D chars / N lines ...]" standing alone. The chars-only
 * variant omits no whole lines, so it needs no span math. */
const OMISSION_MARKER_LINE =
  /^\[\.\.\. omitted \d+ chars \/ (\d+) lines \.\.\.\]$/;

/** One structured compaction cut as piread publishes it in
 * `details.compaction.omissions[]` (C3): absolute 1-based file lines, with
 * the chars/lines counts the model-visible marker states. */
export interface CompactionOmission {
  startLine: number;
  endLine: number;
  chars: number;
  lines: number;
}

/** Validated visibility metadata from piread's opt-in broad profile. The
 * native envelope is authoritative for this profile because rendered text can
 * contain a footer, lossy UTF-8 lines, or no source lines at all. */
export interface BroadReadCoverage {
  spans: LineSpan[];
  totalLines: number;
  nextOffset: number | null;
  eof: boolean;
  completeFile: boolean;
}

/** Interpret broad-read metadata conservatively. Any malformed or
 * request-inconsistent payload certifies nothing; gaps in `windows` remain
 * unread, including lossy or partial source lines. */
export function broadReadCoverage(
  value: unknown,
  requested: LineSpan,
): BroadReadCoverage | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as {
    windows?: unknown;
    totalLines?: unknown;
    nextOffset?: unknown;
  };
  if (
    !Number.isSafeInteger(raw.totalLines) ||
    (raw.totalLines as number) < 0 ||
    !Array.isArray(raw.windows) ||
    !(
      raw.nextOffset === null ||
      (Number.isSafeInteger(raw.nextOffset) &&
        (raw.nextOffset as number) >= requested.start &&
        (raw.nextOffset as number) <= (raw.totalLines as number))
    )
  ) return undefined;

  const totalLines = raw.totalLines as number;
  const nextOffset = raw.nextOffset as number | null;
  const spans: LineSpan[] = [];
  let priorEnd = requested.start - 1;
  for (const pair of raw.windows) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !Number.isSafeInteger(pair[0]) ||
      !Number.isSafeInteger(pair[1])
    ) return undefined;
    const [start, end] = pair as [number, number];
    if (
      start < requested.start ||
      start > end ||
      end > requested.end ||
      end > totalLines ||
      start <= priorEnd ||
      (nextOffset !== null && end >= nextOffset)
    ) return undefined;
    spans.push({ start, end });
    priorEnd = end;
  }

  const eof = nextOffset === null;
  const completeFile =
    eof &&
    requested.start === 1 &&
    (totalLines === 0 || coversAll(spans, { start: 1, end: totalLines }));
  return { spans, totalLines, nextOffset, eof, completeFile };
}

/** Structured omissions are honored only when they cover the same cuts the
 * content's markers describe — otherwise the gate falls back to the walked
 * marker math (binary/gate version skew fails closed, never silently
 * over-covers). */
const structuredOmissions = (
  omissions: CompactionOmission[] | null | undefined,
  markerCount: number,
): CompactionOmission[] | undefined =>
  Array.isArray(omissions) &&
  omissions.length === markerCount &&
  omissions.every(
    (o) =>
      Number.isInteger(o?.startLine) &&
      Number.isInteger(o?.endLine) &&
      o.startLine >= 1 &&
      o.startLine <= o.endLine,
  )
    ? omissions
    : undefined;

/** Rendered coverage of a possibly-elided read body (backlog §9 + C3):
 * walks the text, treats each line-omission marker (and the blank
 * separators piread pads it with) as a gap of the marker's stated line
 * count, and maps the surviving runs onto file lines starting at
 * `startLine`. Only the rendered runs entered context, so only they may
 * certify; `gaps` is the complement — elided lines that never entered
 * context and stay readable. When piread's structured `omissions[]` names
 * the same cuts, its absolute ranges win (no re-derivation from
 * model-visible text). Returns undefined when no line-omission marker is
 * present — callers keep their legacy whole-window certification.
 * Under-certifies (never over) when a real blank line sits directly at an
 * elision boundary: dropped, not counted. */
export function renderedCoverageFromBlocks(
  content: unknown[],
  startLine: number,
  omissions?: CompactionOmission[] | null,
  winEnd?: number,
): { spans: LineSpan[]; gaps: LineSpan[] } | undefined {
  const text = blocksToText(content);
  if (!text) return undefined;
  const { lines, truncated: hasTailNotice } = stripTailNotice(text.split("\n"));
  const omits: { at: number; lines: number }[] = [];
  const skip = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    const m = OMISSION_MARKER_LINE.exec(lines[i].trim());
    if (!m) continue;
    omits.push({ at: i, lines: Number(m[1]) });
    if (i > 0 && lines[i - 1].trim() === "") skip.add(i - 1);
    if (i + 1 < lines.length && lines[i + 1].trim() === "") skip.add(i + 1);
  }
  if (omits.length === 0) return undefined;
  const walk = (
    src: CompactionOmission[] | undefined,
  ): { spans: LineSpan[]; gaps: LineSpan[]; end: number } => {
    const spans: LineSpan[] = [];
    const gaps: LineSpan[] = [];
    let cursor = startLine;
    for (let i = 0; i < lines.length; i++) {
      const k = omits.findIndex((o) => o.at === i);
      if (k >= 0) {
        const s = src?.[k];
        const abs =
          s && s.endLine - s.startLine + 1 === omits[k].lines ? s : undefined;
        if (abs) {
          gaps.push({ start: abs.startLine, end: abs.endLine });
          cursor = abs.endLine + 1;
        } else {
          gaps.push({ start: cursor, end: cursor + omits[k].lines - 1 });
          cursor += omits[k].lines;
        }
        continue;
      }
      if (skip.has(i)) continue;
      const last = spans[spans.length - 1];
      if (last && last.end === cursor - 1) last.end = cursor;
      else spans.push({ start: cursor, end: cursor });
      cursor++;
    }
    return { spans, gaps, end: cursor };
  };
  // Backward anchor (2026-10-28): the read window's end is ground truth —
  // the last rendered line IS the window's last line. A blank line dropped
  // at an elision boundary (compress.rs head-tail join) leaves the forward
  // walk's tail run one line short of winEnd; the shortfall shifts the
  // final run onto winEnd and widens the gap before it. Widening only —
  // never certifies a line the walk had as covered; an over-run clamps.
  // Single-marker shapes only (the only cut compact() emits).
  // AB-2 (2026-11-18 audit): widening is a compensation for join-dropped
  // boundary blanks ONLY. A no-notice shortfall larger than that budget is
  // window fiction — the requested window ran past EOF (winEnd = offset +
  // limit - 1 names lines that do not exist), so folding it into the final
  // gap marked rendered tail lines as elided and broke the structured fence
  // below (walked.end was overwritten to winEnd+1), discarding the correct
  // structured ranges on every EOF-overshooting compacted read (141/141
  // corpus findings, rendered gap always wider than structured).
  // The head-tail join can drop no more than the blank separators at the
  // cut boundary (one per side); a notice proves the file continues past
  // the rendered tail, so a notice-backed shortfall of any size stays a
  // real anomaly and keeps widening (fail closed).
  const JOIN_DROP_BUDGET = 2;
  const anchorEnd = (
    w: { spans: LineSpan[]; gaps: LineSpan[]; end: number },
  ): typeof w => {
    if (winEnd === undefined || w.spans.length === 0) return w;
    const last = w.spans[w.spans.length - 1]!;
    if (last.end > winEnd) {
      last.end = winEnd;
      w.end = winEnd + 1;
      return w;
    }
    if (
      last.end < winEnd &&
      w.gaps.length > 0 &&
      (hasTailNotice || winEnd - last.end <= JOIN_DROP_BUDGET)
    ) {
      const delta = winEnd - last.end;
      const g = w.gaps[w.gaps.length - 1]!;
      const cut = g.end;
      g.end += delta;
      if (last.start > cut) last.start += delta;
      last.end = winEnd;
      w.end = winEnd + 1;
    }
    return w;
  };
  const walked = anchorEnd(walk(undefined));
  const structured = structuredOmissions(omissions, omits.length);
  if (!structured) return { spans: walked.spans, gaps: walked.gaps };
  const viaStructured = walk(structured);
  // Consistency fence: structured ranges must reconstruct the same window
  // arithmetic the marker counts imply; any drift falls back to the walk
  // (fails closed — never silently over-covers).
  return viaStructured.end === walked.end
    ? { spans: viaStructured.spans, gaps: viaStructured.gaps }
    : { spans: walked.spans, gaps: walked.gaps };
}

/** Backlog §9 wrapper: the rendered spans alone. */
export function renderedSpansFromBlocks(
  content: unknown[],
  startLine: number,
  omissions?: CompactionOmission[] | null,
  winEnd?: number,
): LineSpan[] | undefined {
  return renderedCoverageFromBlocks(content, startLine, omissions, winEnd)
    ?.spans;
}
