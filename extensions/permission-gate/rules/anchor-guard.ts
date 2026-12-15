/** Anchor Guard (AG): edit-call oldText pre-validation — existence (exact +
 * fuzzy), uniqueness with line numbers, intra-call overlap — with actual file
 * context on a miss so the model fixes its anchor in one retry. Also derives
 * the post-application line spans R1 certifies, the pre-edit stat (drift
 * check) and whether any anchor matched only fuzzily. */
import { readFile } from "fs/promises";
import { hashText, normPath, snapshot } from "./read-coverage.ts";
import type { CoverageEntry, LineSpan } from "./read-coverage.ts";

export interface EditEntry {
  oldText: string;
  newText: string;
}

/** Mirror of edit-diff.js normalizeForFuzzyMatch: trailing ws, NFKC, smart quotes/dashes/spaces */
function normalizeForFuzzyMatch(text: string): string {
  return text
    .normalize("NFKC")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g, "-")
    .replace(/[\u00A0\u2002-\u200A\u202F\u205F\u3000]/g, " ");
}

export const toLF = (text: string): string =>
  text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

/** 1-based line number of a character index (line boundaries survive normalization) */
function lineOf(content: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < content.length; i++)
    if (content[i] === "\n") line++;
  return line;
}

function snippetAround(
  content: string,
  line: number,
  spanLines: number,
  pad = 2,
  maxLines = 8,
): string {
  const lines = content.split("\n");
  const start = Math.max(1, line - pad);
  const end = Math.min(lines.length, line + spanLines + pad - 1);
  const shown = Math.min(end, start + maxLines - 1);
  const width = String(shown).length;
  const parts: string[] = [];
  for (let n = start; n <= shown; n++)
    parts.push(`${String(n).padStart(width)} | ${lines[n - 1]}`);
  if (shown < end) parts.push("…");
  return parts.join("\n");
}

/** Longest run of anchor lines (from the tail, else the head) that exists in fuzzyContent */
function findClosestFragment(
  fuzzyContent: string,
  oldText: string,
): { index: number; lines: number; end: "tail" | "head" } | undefined {
  const lines = oldText.split("\n");
  for (let take = lines.length; take >= 1; take--) {
    const tail = normalizeForFuzzyMatch(
      lines.slice(lines.length - take).join("\n"),
    );
    if (tail.trim()) {
      const index = fuzzyContent.indexOf(tail);
      if (index !== -1) return { index, lines: take, end: "tail" };
    }
    const head = normalizeForFuzzyMatch(lines.slice(0, take).join("\n"));
    if (head.trim()) {
      const index = fuzzyContent.indexOf(head);
      if (index !== -1) return { index, lines: take, end: "head" };
    }
  }
  return undefined;
}

/**
 * Validates an edit call's anchors; returns a block (with corrective context)
 * or the call's post-application edited line spans (exact-match anchors only)
 * if ok.
 */

/**
 * P3 (2026-11-01): a block that says "not found" leaves the model with one
 * cheap-looking move — read the file again — and that round re-bills the whole
 * prefix. The guard already holds the content, so it can hand back the region
 * the anchor meant: the real bytes to paste as `oldText`, plus the exact
 * `piread` call for when more context is needed. Bounded on purpose (15 lines,
 * ~1.5 KB): a remedy is a pointer, not a file dump.
 */
const REMEDY_MAX_LINES = 15;
const REMEDY_MAX_CHARS = 1_500;

function remedyWindow(
  content: string,
  oldText: string,
  filePath: string,
): string | undefined {
  const anchorLines = oldText.split("\n");
  // Probe the most distinctive lines of the intended anchor, longest first: a
  // short generic line (`}`, `  return;`) matches everywhere and would point at
  // the wrong region.
  const probes = anchorLines
    .map((l) => l.trim())
    .filter((l) => l.length >= 8)
    .sort((a, b) => b.length - a.length)
    .slice(0, 5);
  const lines = content.split("\n");
  for (const probe of probes) {
    const at = content.indexOf(probe);
    if (at === -1) continue;
    const line = lineOf(content, at);
    const start = Math.max(1, line - 1);
    const end = Math.min(
      lines.length,
      start - 1 + Math.max(anchorLines.length + 2, REMEDY_MAX_LINES),
    );
    const window = lines.slice(start - 1, end);
    let text = window.join("\n");
    if (text.length > REMEDY_MAX_CHARS)
      text = `${text.slice(0, REMEDY_MAX_CHARS)}\n…`;
    return (
      `Closest region, paste as oldText — piread {path: '${filePath}', offset: ${start}, limit: ${window.length}} only if you need more:\n` +
      `<<<\n${text}\n>>>`
    );
  }
  return undefined;
}

export async function validateEditAnchors(
  input: {
    path?: unknown;
    edits?: unknown;
  },
  cwd?: string,
  cov?: CoverageEntry,
  /** AG2 (editRegionGuard): when false, the M2 check downgrades to
   * Claude-Code parity — the path having been read this session suffices;
   * the per-anchor region-intersect is skipped. Never-read still blocks. */
  regionGuard = true,
  /** Lines this session's own search PRINTED for this path (2026-10-27).
   * Printed rows are content in context, like a read span: a
   * bulk edit anchored on a line rg just showed must not pay a piread for
   * text already on screen. Path-only seeds (`rg -l`, `wc -l`) carry no lines
   * and certify nothing. */
  searchShown?: Set<number>,
  /** Consent validates the exact preview even if the coverage rule is off. */
  reviewOnly = false,
): Promise<
  | {
      block: true;
      reason: string;
      stale?: boolean;
      /** Which config key owns the decision: AG (hard) or AG2 (relaxable). */
      rule?: "editAnchorGuard" | "editRegionGuard";
    }
  | {
      spans?: LineSpan[];
      origSpans?: { i: number; start: number; end: number }[];
      firstEditedLine?: number;
      regions?: { start: number; end: number; delta: number }[];
      delta?: number;
      preStat?: { mtimeMs: number; size: number };
      fuzzy?: boolean;
      /** Relaxation A (2026-10-29): the file drifted since the certified
       * read (stat or hash), but every anchor matched the CURRENT content
       * exactly — the edit passes with this note and M2 skipped (the exact
       * match is the binding evidence; stale spans are the wrong coordinate
       * system for a region check). */
      staleNote?: string;
    }
  | undefined
> {
  const edits = input.edits;
  if (!Array.isArray(edits)) return; // let the tool's own validation respond

  const absPath = normPath(input.path, cwd);
  const display = String(input.path ?? "");
  let content: string;
  try {
    const raw = await readFile(absPath, "utf8");
    content = toLF(raw).replace(/^\uFEFF/, "");
  } catch {
    return; // unreadable/missing file: the edit tool reports it
  }
  // item 6 (2026-10-11): pre-edit stat — the tool_result compares it against
  // the coverage snapshot to drop externally-drifted spans instead of
  // re-validating them against the post-edit file
  const preStat = await snapshot(absPath);

  // S5 M1 (2026-10-16): stale-bind. The coverage entry's stat is the last
  // content this session certified into context; if the file drifted since
  // (external writer: bash, git, watcher), the anchors were built against
  // old bytes — one that still matches SOMEWHERE in the drifted file lands
  // silently in the wrong place. Missing entry/stat fails open like the
  // existing freshness posture (spec §5.1); M2 owns the never-read case.
  // Relaxation A (2026-10-29): drift alone no longer blocks — record it and
  // let matching decide. Every anchor exact in the CURRENT content is
  // binding evidence (the edit lands on exactly those bytes); any miss,
  // fuzzy match or duplicate reverts to the Stale block below (one targeted
  // re-read).
  const staleBlock = (drift: string) => {
    const shown = display.length > 57 ? `…${display.slice(-56)}` : display;
    return {
      block: true as const,
      stale: true as const,
      reason:
        `Anchor Guard (Stale): '${shown}' ${drift} — re-read the region with the piread tool (path/offset/limit), then re-send the edit.`,
    };
  };
  const staleDrift =
    cov?.stat &&
    preStat &&
    (cov.stat.mtimeMs !== preStat.mtimeMs || cov.stat.size !== preStat.size)
      ? "changed on disk since your last read (mtime/size)"
      : cov?.hash && cov.hash !== hashText(content)
        ? "changed without mtime/size change (fast write / restored mtime)"
        : undefined;

  // S5 M3 (2026-10-16): content-hash chain — closes the same-stat tail M1
  // cannot see (sub-ms same-size writes, deliberate utimes/touch -r
  // restores). Both sides hash the same normalized view; entries never
  // carry a hash above the 1 MiB cap (hashFile), so the compare self-skips
  // there, and plain reads store no hash (spec §5.3) — the read→same-stat-
  // drift→edit tail stays stat-only (residual R2). A block carries
  // stale: true so the caller drops the (now disproven) coverage entry —
  // otherwise R1 would block the corrective re-read as a dup-read.
  const fuzzyContent = normalizeForFuzzyMatch(content);
  // verified exact-match spans, for the intra-call overlap check
  const spans: { i: number; start: number; end: number }[] = [];
  // fuzzy-matched anchors contribute no span (index only exists in normalized
  // space) — and mark the call fuzzy so tool_result drops the path's coverage
  // instead of certifying line math that skipped them (2026-10-11)
  let fuzzyUsed = false;

  for (let i = 0; i < edits.length; i++) {
    const oldText = toLF(String((edits[i] as EditEntry)?.oldText ?? ""));
    if (!oldText) continue; // tool has a dedicated empty-oldText error

    const exact = content.indexOf(oldText);
    const fuzzy = normalizeForFuzzyMatch(oldText);

    // stale + any non-exact anchor (miss OR fuzzy): the anchor references
    // bytes the drift disproved — the Stale remedy (one re-read) beats
    // fixing the anchor against content the model never certified
    if (staleDrift && exact === -1) return staleBlock(staleDrift);

    if (exact === -1 && !fuzzy) {
      return {
        block: true,
        reason: `Anchor Guard: edits[${i}].oldText not found in ${String(input.path)}. Use a nonblank anchor.`,
      };
    }
    if (exact === -1 && fuzzyContent.indexOf(fuzzy) === -1) {
      const frag = findClosestFragment(fuzzyContent, oldText);
      // frag.end is the matched EDGE ("head"|"tail"), not a count: report the
      // line count plus which edge matched, so the hint is actionable.
      const edge = frag?.end === "head" ? "first" : "last";
      const near = frag
        ? `Its ${edge} ${frag.lines} line(s) occur at line ${lineOf(fuzzyContent, frag.index)}; the inferred lines around them are wrong:\n${snippetAround(content, lineOf(fuzzyContent, frag.index), frag.lines)}\nUse these exact lines (incl. whitespace) as oldText.`
        : `No part exists — rebuild oldText from the window already in context; use the piread tool (path/offset/limit) only for a region not yet in context.`;
      const fragLine = frag ? lineOf(fuzzyContent, frag.index) : undefined;
      const remedy = remedyWindow(content, oldText, String(input.path));
      const hint = frag
        ? `\nRead it with piread {path: '${String(input.path)}', offset: ${Math.max(1, fragLine! - 1)}, limit: ${Math.min(15, frag.lines + 2)}} when you need the whole unit.`
        : remedy
          ? ` ${remedy}`
          : "";
      return {
        block: true,
        reason:
          `Anchor Guard: edits[${i}].oldText not found in ${String(input.path)} (exact+fuzzy). ${near}${hint}`,
      };
    }

    // Match native's non-overlapping count, even for an exact anchor. An
    // exact blank anchor uses the UTF-16 empty-separator count, with no lines.
    const lines: number[] = [];
    let count = 0;
    if (fuzzy) {
      for (let at = fuzzyContent.indexOf(fuzzy); at !== -1; at = fuzzyContent.indexOf(fuzzy, at + fuzzy.length)) {
        count++;
        if (lines.length < 5) lines.push(lineOf(fuzzyContent, at));
      }
    } else {
      count = Math.max(0, fuzzyContent.length - 1);
    }
    if (count > 1) {
      const locations = lines.length ? ` (lines ${lines.join(", ")})` : "";
      return {
        block: true,
        reason:
          `Anchor Guard: edits[${i}].oldText occurs ${count}× in ${String(input.path)}${locations}. ` +
          "Widen the anchor with adjacent lines until unique.",
      };
    }

    // overlap (exact matches only — fuzzy indices live in normalized space)
    if (exact !== -1) {
      const start = exact;
      const end = exact + oldText.length;
      for (const s of spans) {
        if (start < s.end && s.start < end) {
          return {
            block: true,
            reason:
              `Anchor Guard: edits[${s.i}] and edits[${i}] overlap in ${String(input.path)} — ` +
              `the edit tool rejects overlapping edits. Merge into one edit (or disjoint anchors).`,
          };
        }
      }
      spans.push({ i, start, end });
    } else {
      fuzzyUsed = true; // this anchor matched only after normalization
    }
  }

  if (reviewOnly) return { fuzzy: fuzzyUsed, preStat };

  // H9/B3 (2026-10-08): edits[] are applied as ONE overlay against the
  // ORIGINAL file — a span's post-edit line depends on edits EARLIER IN THE
  // FILE, not on array order (the old in-loop delta accumulated array order
  // and mis-certified out-of-order calls). Position-sort, then fold deltas.
  // B4: also report the first edited ORIGINAL line — tool_result truncates
  // stale coverage at it, because every line below a line-count-changing
  // edit shifted and old spans there describe different content.
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const edited: LineSpan[] = [];
  // S5 M2 (2026-10-16): ORIGINAL 1-based line span per exact anchor — the
  // region whose certified presence in context M2 requires (spec §5.2)
  const origSpans: { i: number; start: number; end: number }[] = [];
  let delta = 0;
  let firstEditedLine = Infinity;
  for (const s of sorted) {
    const oldLines = toLF(
      String((edits[s.i] as EditEntry)?.oldText ?? ""),
    ).split("\n").length;
    const newLines = String((edits[s.i] as EditEntry)?.newText ?? "").split(
      "\n",
    ).length;
    const oStart = lineOf(content, s.start);
    origSpans.push({ i: s.i, start: oStart, end: oStart + oldLines - 1 });
    if (oStart < firstEditedLine) firstEditedLine = oStart;
    const eStart = oStart + delta;
    edited.push({ start: eStart, end: eStart + newLines - 1 });
    delta += newLines - oldLines;
  }

  // S5 M2 (2026-10-16): region-read requirement. An edit is bound to content
  // the session actually certified: no coverage at all → the anchors came
  // from assumption or bash output (the luck-match silent-corruption class);
  // a region-intersect miss → the anchor's lines were never in context.
  // Fuzzy anchors carry no original span (indices live in normalized space)
  // — existence of coverage suffices for them (residual R3). Coordinate
  // spaces align: M1/M3 just proved the file identical to the latest
  // certification, and spans truncated at firstEditedLine kept only
  // unshifted lines (spec §5.2 alignment argument). Under drift
  // (Relaxation A) that proof is gone — the spans describe DISPROVEN bytes,
  // the wrong coordinate system for a region check — so M2 is skipped
  // there: the exact match against current content is the binding evidence.
  if (!staleDrift) {
    const shown = display.length > 57 ? `…${display.slice(-56)}` : display;
    // fuzzy anchors carry no original span (normalized space) — no line can be
    // matched against a printed row, so they stay on the read requirement
    const shownHit = (start: number, end: number) => {
      for (const l of searchShown ?? [])
        if (l >= start && l <= end) return true;
      return false;
    };
    if (!cov) {
      const first = origSpans[0];
      if (!first || !shownHit(first.start, first.end)) {
        // A search that named this path but landed outside the target lines is
        // the usual dead end: the block is correct (nobody certified those
        // lines), yet it reads like a conflict with Locate-first. Name the line
        // the search did hit so the remedy is obvious instead of looking like a
        // loop between the two rules.
        const nearest = [...(searchShown ?? [])].reduce<number | undefined>(
          (best, l) =>
            first === undefined || best === undefined
              ? (best ?? l)
              : Math.abs(l - first.start) < Math.abs(best - first.start)
                ? l
                : best,
          undefined,
        );
        const why =
          first !== undefined && nearest !== undefined
            ? ` Your search on this path hit line ${nearest}, outside ${first.start}–${first.end}.`
            : "";
        return {
          block: true,
          reason:
            `Anchor Guard (Unread): '${shown}' not read this session — ` +
            (first
              ? `read lines ${first.start}–${first.end} with the piread tool (piread {path:'${String(input.path)}', offset:${first.start}, limit:${first.end - first.start + 1}}) first.`
              : `read it with the piread tool (piread {path:'${String(input.path)}'}) first.`) +
            why,
        };
      }
    }
    if (regionGuard) {
      // C2: when a target sits in a recorded compaction gap, say so — the
      // remedy read is sanctioned (R1 blocks only fully covered windows), so
      // the gap marker must not read as a "never re-read" instruction
      // (AGENTS.md gate contract / tool-use.md Re-reads). Collect EVERY uncovered region first: a batch
      // with N uncertified regions must cost one retry, not N — read them
      // all, then resend the batch once.
      const inGap = (s: { start: number; end: number }) =>
        cov?.gaps?.some((g) => g.start <= s.end && s.start <= g.end) ?? false;
      const misses: { i: number; start: number; end: number }[] = [];
      for (const os of origSpans) {
        const covered =
          (cov?.spans.some(
            (cs) => cs.start <= os.end && os.start <= cs.end,
          ) ??
            false) || shownHit(os.start, os.end);
        if (!covered) misses.push({ i: os.i, start: os.start, end: os.end });
      }
      if (misses.length > 0) {
        const per = misses.map(
          (m) =>
            `edits[${m.i}] targets lines ${m.start}–${m.end}, not in context yet — read lines ` +
            `${m.start}–${m.end} with the piread tool ` +
            `(piread {path:'${String(input.path)}', offset:${m.start}, limit:${m.end - m.start + 1}}) first.` +
            (inGap(m)
              ? " The target falls in a compaction gap — this sub-window read is permitted."
              : ""),
        );
        return {
          block: true,
          rule: "editRegionGuard",
          reason:
            misses.length === 1
              ? `Anchor Guard (Unread): '${shown}' ${per[0]}`
              : `Anchor Guard (Unread): '${shown}' ${misses.length} unread target regions in this batch — read every listed region, then resend the batch once. ${per.join(" ")}`,
        };
      }
    }
  }

  return {
    spans: edited.length ? edited : undefined,
    origSpans: origSpans.length ? origSpans : undefined,
    // backlog §8: per-edit ORIGINAL regions + deltas — tool_result rebases
    // prior certified spans by the regions above each span (not one total
    // delta) and splits straddlers instead of dropping them
    regions: origSpans.length
      ? origSpans.map((os) => {
          const newLines = String(
            (edits[os.i] as EditEntry)?.newText ?? "",
          )
            .split("\n")
            .length;
          return {
            start: os.start,
            end: os.end,
            delta: newLines - (os.end - os.start + 1),
          };
        })
      : undefined,
    firstEditedLine:
      edited.length && firstEditedLine !== Infinity
        ? firstEditedLine
        : undefined,
    preStat,
    fuzzy: fuzzyUsed || undefined,
    delta: edited.length ? delta : undefined,
    staleNote: staleDrift
      ? `Anchor Guard (Stale-relaxed): '${
          display.length > 57 ? `…${display.slice(-56)}` : display
        }' ${staleDrift}, but every anchor matched the current file exactly — edit allowed; surrounding context may differ from your last read.`
      : undefined,
  }; // all anchors verified: let the edit proceed (possibly Stale-relaxed)
}
