/**
 * Permission gate — mechanical enforcement of AGENTS.md tool-call rules.
 * Blocks violations with a corrective reason before the tool runs, or caps
 * output after it; every block reason carries the fix.
 *
 * Rule catalog (ID | mechanism | what is enforced) — one canonical home in
 * extensions/README.md; the key↔ID map is RULE_IDS in loader.ts, and
 * config.json accepts either spelling (IDs there). Destructive matching is
 * a TRIPWIRE, not a boundary — see destructive.ts. Change history lives in
 * git log.
 */
import { isToolCallEventType } from "@earendil-works/pi-coding-agent";
import { spawnSync } from "child_process";
import { config, RULE_IDS, ruleBlocks, ruleEnabled, ruleSeverity, setYolo, yoloActive } from "./loader.ts";
import { CADENCE_CTX_TOKENS, CADENCE_TURNS } from "./cadence.ts";
import { createAutopilot } from "./autopilot.ts";
import { reviewDestructive, type ConsentPresenter, type ShellReview } from "./operation-consent.ts";
import { effectiveBashCommand, registerStockDispatchChecks } from "./stock-dispatch.ts";
import { boundedShellRead } from "./rules/bounded-shell-read.ts";

/** Bash-kind predicate: `bash` plus the native `superbash` tool (2026-10-18
 * superbash adoption). Both share the bash schema and both must run the full
 * bash rule set — H1 output cap, R10 re-run guard, destructive analysis,
 * malformed-input check, and mutation tracking. `isToolCallEventType` has no
 * `superbash` overload (pi only types built-in names), so the native name is
 * checked alongside it; the input shape is the bash input shape. */
function isBashKind(event: { toolName: string }): boolean {
  return event.toolName === "bash" || event.toolName === "superbash";
}

import type { ExtensionAPI, ExtensionContext, ExtensionHandler, ToolCallEvent, ToolResultEvent, ToolResultEventResult } from "@earendil-works/pi-coding-agent";
import { createHash, randomUUID } from "crypto";
import { homedir } from "os";
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
  existsSync,
  statSync,
} from "fs";
import { readFile, lstat } from "fs/promises";
import { basename, dirname, join } from "path";
import { fileURLToPath } from "url";

import { showReadOnly } from "../operator-ui/read-only.ts";
import { BASH_CAP_BYTES, BASH_CAP_LINES, GATE_DIET_CHARS } from "./bounds.gen.ts";
import { toLF, validateEditAnchors } from "./rules/anchor-guard.ts";
import { admitResultNotice, blockFamilyOf, boundResultBody, capBashOutput, capReadOutput, isRustCompressed, resultBudget, resultText, visibleLineCount } from "./rules/bash-cap.ts";
import { scrubBashText } from "./rules/output-scrub.ts";
import {
  copyTargetOf,
  literalRemovalTargetsOf,
  isYoloInstall,
  PROTECTED_PREFIX_RE,
  writtenTargetsOf,
  isMutatingCommand,
  isTmpAllowPath,
  tmpAllowed,
  realpathish,
  normalizeSegment,
  segmentDestructive,
  splitSegments,
  tmpWriteTargetsOf,
  executesRecordedTmpTarget,
  protectedWrittenTargetOf,
  protectedCopyTargetOf,
} from "./rules/destructive.ts";
import { validateCommitMessages } from "./rules/commitlint.ts";
import {
  broadReadCoverage,
  certify,
  countFileLines,
  countTextLines,
  coversAll,
  finalReadCoverage,
  finalReadVisibility,
  HASH_CAP_BYTES,
  hashFile,
  hashText,
  locateReadCoverage,
  normPath,
  overlapLines,
  renderedCoverageFromBlocks,
  renderedSpansFromBlocks,
  recordGaps,
  shiftSpansForEdit,
  snapshot,
  viewCommandOf,
} from "./rules/read-coverage.ts";
import type {
  CompactionOmission,
  CoverageEntry,
  LineSpan,
  ViewCommand,
} from "./rules/read-coverage.ts";
import { toolchainCheck } from "./rules/toolchain.ts";
import { permissionGateEnabled } from "../shared/permission-gate-setting.ts";
import { readHits } from "../shared/read-hits.ts";

// Suggest exact arguments only for a literal view or the source of a
// recognized read-only pipeline. Never rewrite or execute the pipeline.
const literalReadPath = String.raw`[\w./][\w./+-]*`;
const literalReader = new RegExp(String.raw`^(?:cat|head(?:[ \t]+(?:-n[ \t]+\d+|-\d+))?|tail[ \t]+-n[ \t]+\+\d+|sed[ \t]+-n[ \t]+(?:\d+(?:,\d+)?p|'\d+(?:,\d+)?p'))[ \t]+(?:${literalReadPath}|'${literalReadPath}'|"${literalReadPath}")$`);

function readerWindowHint(cmd: string, cwd: string | undefined): string | undefined {
  const standalone = cmd.trim();
  const pipe = /^([^|\r\n]+)\|[ \t]*(?:wc[ \t]+-[lwc]|sort|uniq(?:[ \t]+-c)?)$/.exec(standalone);
  const source = pipe ? pipe[1].trimEnd() : standalone;
  if (!literalReader.test(source)) return undefined;
  const view = viewCommandOf(source, cwd, normPath, existsSync);
  if (!view || !Number.isSafeInteger(view.from) || view.from < 1) return undefined;
  const { path, from, to } = view;
  if (pipe && to === Infinity) return undefined;
  if (to !== Infinity && (!Number.isSafeInteger(to) || to < from)) return undefined;
  const input = {
    path,
    ...(from !== 1 || to !== Infinity ? { offset: from } : {}),
    ...(to !== Infinity ? { limit: to - from + 1 } : {}),
  };
  const reason = pipe
    ? ("Hygiene (Reader-bypass): Read the source with piread " + JSON.stringify(input) +
      ". This does not run the downstream filter.")
    : ("Hygiene (Reader-bypass): Call the tool directly, not superbash: piread " + JSON.stringify(input) + ".");
  return reason.length <= GATE_DIET_CHARS ? reason : undefined;
}
import { isVerifyCommand } from "./rules/phase.ts";
import {
  FAILURE_LOOP_AT,
  createTurnState,
  lg1GateMutation,
  lg1RecordMutation,
  lg1RecordResult,
  phaseRecord,
  resetTurnParts,
} from "./rules/turn-state.ts";
import {
  effectiveCwd,
  enumeratesPaths,
  hitAnchorsWindow,
  hitLinesLabel,
  hitWindowHint,
  isSearchSegment,
  searchCheck,
  swallowCheck,
  readerBypassCheck,
  searchHitsFrom,
  searchedPathsFrom,
} from "./rules/search-guard.ts";

// ---- R1b + cadence thresholds (see index header table: R1b, CN) ----
/** big-read gate: a whole-file-ish request for a file larger than this is
 * blocked with a targeted-window reason (44KB/51KB whole-file reads rode two
 * sessions' prefixes; the read tool's own 2000-line/50KB truncation is too
 * generous to be the only brake). 2026-10-18: floor lowered 24KB→10KB —
 * piread compacts any read past its 2KB model budget, so a ~14KB whole read
 * came back with 11.5KB elided and still counted as "read" (2026-10-18
 * whole-read session). The gate must fire before compaction does. */
const BIG_READ_BYTES = 10_000;
/** a requested window at least this wide counts as whole-file-ish */
const BIG_READ_WIN = 500;
/** R1x overlap bar: fraction of a read's rendered lines already certified
 * that trips the note (warn) or block (error). 2026-10-26 session audit:
 * >=50% = 149 avoidable re-reads/wk across 33 sessions (vs 94 at 70%),
 * ~2.6K re-fetched lines — the ledgering slips (batch duplicate windows,
 * post-elision re-fetch of rendered runs) sit at 0.5-1.0; warn severity
 * carries a ~13%-of-reads note rate without gating anything. */
const R1X_OVERLAP = 0.5;
/** R1c locate-first: a window at least this wide on a path never searched
 * this session is a guess about where the content is. Kept well above
 * ordinary targeted reads (narrow-window cases read 5-50 lines) so a
 * legitimate first read still passes. */
const LOCATE_MIN_WIN = 100;
/** R10: re-running an unchanged base command inside this window re-sends output already in context */
const RERUN_WINDOW_MS = 10 * 60_000;
/** Re-block window: shorter than R10 — the verbatim re-send pattern is immediate (2026-10-08 audit: 3s and 2.5s gaps) */
const REBLOCK_WINDOW_MS = 2 * 60_000;
/**
 * 16.2 (2026-11-02) symmetric decision log: declines surface as isError
 * tool results but approvals left no structured record, so a post-hoc audit
 * could not reconstruct what was allowed. One append-only NDJSON record per
 * confirm-path verdict, both lanes (user approval and subagent fail-closed).
 * Commands are hashed, never logged raw — they can carry secrets and prose.
 * homedir() resolves and mkdir runs on every write (nothing cached at import),
 * so a fake HOME set later in the same process still captures the file.
 */
const logDecision = (verdict: "allow" | "block", raw: string): void => {
  try {
    const file = join(homedir(), ".pi", "agent", "logs", "gate-decisions.ndjson");
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(
      file,
      `${JSON.stringify({
        ts: new Date().toISOString(),
        verdict,
        rule: "destructiveConfirm",
        commandHash: createHash("sha256").update(raw).digest("hex").slice(0, 16),
      })}\n`,
    );
  } catch {
    // best-effort audit: a logging failure must never change a verdict or break the tool call
  }
};
/**
 * Opt-in coverage trace (2026-11-02): a block that refuses an anchor the
 * session had just read cannot be explained from the block text alone. With
 * the flag file `<agent-home>/.cache/gate-trace.on` present, every coverage
 * certify/drop and every anchor decision appends one NDJSON line to
 * `logs/gate-trace.ndjson`, so the turn can be replayed step by step. Flag
 * absent → one existsSync per event, nothing written.
 */
export const traceGate = (record: Record<string, unknown>): void => {
  try {
    const home = join(homedir(), ".pi", "agent");
    if (!existsSync(join(home, ".cache", "gate-trace.on"))) return;
    const file = join(home, "logs", "gate-trace.ndjson");
    appendFileSync(
      file,
      `${JSON.stringify({ ts: new Date().toISOString(), ...record })}\n`,
    );
  } catch {
    // diagnostics only: a trace failure must never change a verdict
  }
};
export default function (pi: ExtensionAPI) {
  if (permissionGateEnabled()) registerPermissionGate(pi);
}

export function registerPermissionGate(pi: ExtensionAPI, presentConsent?: ConsentPresenter) {
  registerStockDispatchChecks(pi);
  // Only route to an available tool. For older hosts without discovery,
  // preserve the previous fail-closed preference.
  const nativeToolActive = (name: string) => pi.getActiveTools?.()?.includes(name) ?? true;

  const autopilot = createAutopilot(yoloActive);
  /**
   * In-context coverage (2026-10-05 audit): per absolute path, the union of
   * line spans whose content this session has already put in context — read
   * results (their actual returned lines), edit results (applied text),
   * writes and images (whole file). A read is blocked only when its requested
   * window is FULLY covered; partial overlap passes (it brings new lines).
   * Resets: session_compact (the summary replaced the content), mtime+size
   * mismatch against the certified snapshot (external change — caught by
   * stat, not guessed from bash command text), a failed edit (context may
   * have drifted).
   *
   * Resume hydration (2026-10-07): session_start replays the prior branch's
   * read/write tool entries through the same certify() path (with an
   * entry-timestamp freshness check), so dup-read coverage survives a
   * process restart; edits clear the path (span derivation needs anchor
   * validation — skipping only loses savings, never adds a false block).
   */
  const coverage = new Map<string, CoverageEntry>();
  /** R1c locate-first: absolute paths a search command named this session. */
  const searchedPaths = new Set<string>();
  /** Phase 2 (audit A6, 2026-11-18): /tmp paths this session planted via a
   * bash redirect/tee — feeding the write-then-execute confirm in the bash
   * tool_call lane. Session-scoped: session_start clears it. */
  const tmpWriteTargets = new Set<string>();
  /** A9 (2026-11-18 audit): bash redirect/tee targets that bound — stat+hash
   * recorded at the tool_result of the allowed write (post-write truth); a
   * later shell write to the same path with a drifted stat blocks Stale
   * (WB parity). Cleared at session_start like the rest. */
  const bashWriteBinds = new Map<
    string,
    { stat: { mtimeMs: number; size: number }; hash?: string }
  >();
  /** A9: bash toolCallId -> bound write targets (absolute), awaiting the
   * tool_result that records their post-write truth. */
  const pendingBashWrites = new Map<string, string[]>();
  /** A9: absolute path -> git-tracked verdict (git ls-files), session cache. */
  const vcsTrackedCache = new Map<string, boolean>();
  /** Record R1c search targets. Local closure: the path resolver and the
   * on-disk probe are already in scope. */
  const recordSearchedPaths = (segs: string[], cwd: string | undefined) => {
    for (const p of searchedPathsFrom(segs, cwd, normPath, existsSync))
      searchedPaths.add(p);
  };
  /** R1c/C4: bash toolCallId -> the cwd its search hits resolve against;
   * set only for search/enumeration commands. `singleFile` marks a search that
   * named exactly one regular file, whose output therefore carries no path
   * prefix. */
  const pendingSearchCalls = new Map<
    string,
    { cwd: string | undefined; singleFile?: string }
  >();
  /** R1c/C4: files a search's OUTPUT named, -> the hit lines it reported
   * (empty set = path-only result, e.g. `rg -l` — any window). */
  const searchHits = new Map<string, Set<number>>();
  /** edit/write toolCallId -> { path, spans?, kind }, awaiting its tool_result */
  const pendingEdits = new Map<
    string,
    {
      path: string;
      spans?: LineSpan[];
      firstEditedLine?: number;
      regions?: { start: number; end: number; delta: number }[];
      delta?: number;
      preStat?: { mtimeMs: number; size: number };
      fuzzy?: boolean;
      kind: "edit" | "write";
      /** A12c (2026-11-18 audit): the realpath the confirm covered, set on
       * confirmed write-lane calls — re-checked when the write lands. */
      realExpected?: string;
    }
  >();
  /** read toolCallId -> { path, win }, awaiting its tool_result */
  const pendingReads = new Map<
    string,
    { path: string; win: LineSpan; fused?: boolean }
  >();
  /** R10: bash toolCallId -> normalized base command, awaiting its tool_result */
  const pendingBash = new Map<string, string>();
  // 2026-10-08 extensions audit (Re-block): pendingBash is only set AFTER all
  // checks pass, so blocked calls leave no tool_result-side trace — keep the
  // verbatim cmd keyed by toolCallId to recognize our own synthesized block
  // results. One lastBlockedBash slot: only the immediately preceding blocked
  // bash call can be "re-sent verbatim".
  const pendingBashFull = new Map<string, string>();
  /** View-command credit (bashViewCredit): bash toolCallId -> parsed
   * single-file view (head/tail/sed -n/cat), awaiting its tool_result */
  const pendingViews = new Map<string, ViewCommand>();

  /** Turn state for the temporal rules (R10/EB/LG1/R11/PH1/CN) — one value,
   * threaded into rules/turn-state.ts, which documents each field. LG1's
   * per-turn counters exist because the observed grind is same-target churn
   * (task.md x9, index.ts x8 inside single user-turns), not error streaks.
   * The AG miss ledger keeps its own map below but shares the turn reset. */
  const turn = createTurnState();
  /** AG repeat-miss hint (2026-10-26 audit v2): anchor blocks are the
   * top LLM error class (94/wk) and cluster in churn turns (27% of all
   * blocks+errors). 2nd+ AG miss on one file in a turn appends a
   * loop-break hint to the block reason. Shares LG1's per-turn reset. */
  let agMisses = new Map<string, number>();
  const AG_MISS_HINT_AT = 2;
  function agMissHint(path: string): string {
    const n = (agMisses.get(path) ?? 0) + 1;
    agMisses.set(path, n);
    return n >= AG_MISS_HINT_AT
      ? ` [miss ${n} on this file this turn — verify the exact target text, then resend once]`
      : "";
  }
  /** Per-turn reset; the AG miss ledger shares the turn boundary. */
  function lg1Reset(): void {
    resetTurnParts(turn);
    agMisses.clear();
  }
  /** PH1 helper: true when a bash result is already at H1's model-visible budget,
   * where the cap (not a phase note) must survive the handler composition. */
  function oversizedBashResult(event: { content?: unknown }): boolean {
    const text = (event.content as { text?: unknown }[] | undefined ?? [])
      .map((c) => (typeof c?.text === "string" ? c.text : ""))
      .join("\n");
    return text.split("\n").length > BASH_CAP_LINES || Buffer.byteLength(text, "utf8") > BASH_CAP_BYTES;
  }

  /** R11: block the next shell call when the streak says the agent is circling —
   * repeated failures with nothing landed in between. */
  function failureLoopGate(): { block: true; reason: string } | undefined {
    if (!ruleEnabled("failureLoopGuard")) return undefined;
    if (turn.lg1ErrStreak < FAILURE_LOOP_AT) return undefined;
    if (turn.mutationSeq !== turn.lg1ErrMutSeq) return undefined;
    return enforce(
      "failureLoopGuard",
      `Loop Guard (R11): ${turn.lg1ErrStreak} consecutive tool failures with no landed change — stop retrying. Say what the failure reports and what you changed, then ask the user before continuing.`,
    );
  }

  /** A15 (2026-11-18): session-scoped warn counter per rule family — a warn
   * ignored three times in one session promotes to a block (behavior-change
   * loop; 2026-11-18 taxonomy: 21% of blocks ended in partial compliance and
   * warns were dead letters). Reset at session_start like the rest. */
  const warnEscalation = new Map<string, number>();
  const ESCALATE_AT = 3;
  // fd is a tool preference: an explicit error still blocks, a warn does not escalate.
  const ESCALATABLE = new Set(["readerBypass", "searchMidPipe"] as const);
  // Model tools cannot modify the gate's control plane.
  const GATE_TREE = dirname(realpathSync(fileURLToPath(import.meta.url)));
  const inGateTree = (abs: string): boolean => {
    if (!abs) return false;
    const inside = (path: string) => path === GATE_TREE || path.startsWith(GATE_TREE + "/");
    for (let path = abs; ; path = dirname(path)) {
      if (inside(path)) return true;
      try { return inside(realpathSync(path)); } catch { /* check nearest existing ancestor */ }
      if (dirname(path) === path) return false;
    }
  };
  const controlPlaneBlock = (tool: string) =>
    blockCall(`Permission Gate (Control plane): ${tool} cannot modify the permission-gate tree.`);

  /**
   * A block returns the reason to the model; nothing is persisted. Session
   * transcripts already record every call and result, so a second on-disk
   * store of the same events was duplicate weight.
   */
  let lastBlock: string | undefined;
  const blockCall = (reason: string): { block: true; reason: string } => {
    lastBlock = reason;
    return { block: true, reason };
  };
  /** `warn` severity: proceed without blocking. */
  /** `warn` severity: proceed without blocking; the reason rides the tool
   * result as a note (pendingWarns) so warn rules teach instead of
   * silently passing (fixes the taught-but-discarded desync, 2026-10-28). */
  const pendingWarns = new Map<string, string[]>();
  const warnCall = (reason: string, id?: string): undefined => {
    if (id) {
      const a = pendingWarns.get(id) ?? [];
      a.push(reason);
      pendingWarns.set(id, a);
    }
    return undefined;
  };
  /**
   * Apply a rule decision at its configured severity: `error` blocks, `warn`
   * records the reason against the call id (when given) and proceeds, `off`
   * stays silent.
   *
   * 2026-11-17: the ladder used to test only `ruleBlocks`, so `off` fell
   * through to warnCall — an off rule still noted on every match (107
   * reader-bypass warns shipped while config.json said `off`, and `warn`
   * looked identical). The enabled check is the one gate every severity
   * decision passes through, so no call site can drift from the config again.
   * /yolo reads as `off` for every non-floor rule (ruleSeverity), so the
   * bypass needs no separate branch here.
   */
  const enforce = (
    key: Parameters<typeof ruleSeverity>[0],
    reason: string,
    id?: string,
  ): { block: true; reason: string } | undefined => {
    if (ruleBlocks(key)) return blockCall(reason);
    if (!ruleEnabled(key)) return undefined;
    if (ESCALATABLE.has(key as never)) {
      const n = (warnEscalation.get(key) ?? 0) + 1;
      warnEscalation.set(key, n);
      if (n >= ESCALATE_AT)
        return blockCall(`${reason} [${n === 3 ? "3rd" : `${n}th`} this session — warns block]`);
    }
    return warnCall(reason, id);
  };
  // S4 fix 1 (2026-10-15, spec §5.2): fail-closed handler wrap — an unexpected
  // exception in ANY handler must never fail open. tool_call → generic internal
  // block (the call never runs; a rejected handler otherwise lets the tool
  // proceed); every other hook passes through with console.error (a
  // post-execution result must not be corrupted; prompt/session hooks have
  // nothing to prevent).
  const guarded = <E, R>(
    hook: string,
    handler: ExtensionHandler<E, R>,
  ): ExtensionHandler<E, R> =>
  async (event, ctx) => {
    try {
      return await handler(event, ctx);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (hook === "tool_call") {
        return blockCall(
          `Permission Gate (Internal): unexpected error while checking this call (${msg}) — failing closed. Ask the user in chat before re-sending.`,
        ) as unknown as R;
      }
      console.error(
        `[permission-gate] ${hook} handler error (passing through): ${msg}`,
      );
      return;
    }
  };
  // pi.on with every handler wrap-checked (above); the cast keeps pi's own
  // overload-checked signatures — the wrapper is type-transparent
  const on = ((
    event: string,
    handler: (e: never, c: never) => unknown,
  ) =>
    pi.on(
      event as never,
      guarded(event, handler as never) as never,
    )) as typeof pi.on;
  pi.registerCommand?.("permissions", {
    description: "Inspect effective gate rules and the last block in this session",
    handler: async (_args, ctx) => {
      const lines = [
        `Gate mode: ${autopilot.active() ? "Autopilot" : yoloActive() ? "yolo" : "standard"}`,
        `Last block: ${lastBlock ?? "none in this run"}`,
        "",
        ...Object.entries(RULE_IDS).map(([key, id]) =>
          `${ruleSeverity(key as keyof typeof RULE_IDS).padEnd(5)}  ${id.padEnd(5)}  ${key}`),
      ];
      await showReadOnly(ctx.ui, "Permission gate status", lines.join("\n"));
    },
  });
  pi.registerCommand?.("autopilot", {
    description: "Restrict this session to selected file reads and review parked reads",
    handler: async (args, ctx) => { autopilot.command(args, ctx); },
  });
  // ---- /yolo (2026-11-12): session-scoped full permission bypass ----
  /** One switch for "do not ask anything": every per-action ask — blocks,
   * warn notes, preference and hygiene rules — goes silent until toggled
   * back or the session ends (session_start resets it; the state itself
   * lives in loader.ts). Industry floor stays: the destructive/protected
   * confirm ladder (YOLO_FLOOR) keeps blocking, matching what bypass
   * modes keep elsewhere. Output caps and scrub stay on: they cap context
   * size, they never ask permission. Explicit "on"/"off" or a bare
   * toggle; anything else is a usage hint. */
  // optional call: stubbed harnesses (tests) may provide `on` only — the
  // bypass seam lives in loader.ts, so a harness without commands loses
  // just the /yolo switch, never the gate
  pi.registerCommand?.("yolo", {
    description: "Toggle full permission bypass for this session (on|off)",
    handler: async (args, ctx) => {
      const a = args.trim().toLowerCase();
      const next = a === "" ? !yoloActive() : a === "on" ? true : a === "off" ? false : undefined;
      if (next === undefined) {
        ctx.ui.notify("Usage: /yolo [on|off] — no argument toggles", "error");
        return;
      }
      if (next && autopilot.active()) {
        ctx.ui.notify("Turn Autopilot off before enabling /yolo.", "error");
        return;
      }
      setYolo(next);
      ctx.ui.notify(
        next
          ? "yolo ON: preference checks and plain install asks off — commit lint, deletion/discard and protected checks stay"
          : "yolo OFF: permission gates restored",
        next ? "warning" : "info",
      );
    },
  });
  // module scope: one process can host several sessions (ctx.newSession, e.g.
  // /handoff, replaces the session in-process) — injection stays suppressed for
  // the replacement session; accepted for now, name documents the scope
  let memoryInjectedThisProcess = false;

  // ---- S4 (2026-10-15, spec §6.8): write/edit protected-path confirm ----
  /** realpath the write/edit target (missing leaf → realpath the parent and
   * rejoin the basename — the common create-through-symlink case); returns
   * the H2 confirm subject when it lands in a protected tree, else undefined */
  const protectedPathReason = (
    tool: string,
    abs: string,
  ): string | undefined => {
    if (!abs) return undefined;
    let real = abs;
    try {
      real = realpathSync(abs);
    } catch {
      try {
        real = join(realpathSync(dirname(abs)), basename(abs));
      } catch {
        return undefined; // unresolvable — the tool's own error handles it
      }
    }
    return !tmpAllowed(real) && PROTECTED_PREFIX_RE.test(real)
      ? `${tool} '${abs.slice(0, 28)}' → protected (symlink-resolved) and`
      : undefined;
  };
  /** WC (2026-11-07 audit, MED) — write-path confinement for the native
   * write tools. piwrite/piedit resolve their targets lexically against the
   * session cwd; a target landing outside it (realpath where resolvable, so
   * an in-cwd symlink cannot launder the escape) confirms through the H2
   * ladder (the destructiveConfirm rule — the same switch that arms the
   * protected-prefix confirm; config-controlled since 2026-11-17, user
   * direction, shipped off — see config.json H2),
   * and a piwrite overwrite of an EXISTING file confirms too — silent
   * overwrite is the finding's failure class — but only while WB's
   * configured severity is off; with the binding active WB owns overwrites
   * analytically (shipped "warn") and the confirm stands down. Allowlist:
   * session cwd tree itself, plus the ~/.pi/efforts ledger tree (reinstated
   * by user direction 2026-11-17: effort ledgers are routine agent scratch
   * and every write confirmed; the exemption covers out-of-cwd AND
   * overwrite, every mode), plus the tmp trees — /tmp and the OS tmp dir
   * (user direction 2026-11-19: agent scratch, parents and subagents
   * alike; PGATE_TMP_ROOTS overrides — see isTmpAllowPath). The
   * confinement root is the handler ctx cwd —
   * a context without one (stubbed harnesses) has nothing to confine
   * against, so the rule skips; the tools' own resolution rung still
   * rejects ../ escapes outright. Returns the H2 confirm subject when the
   * write must confirm, else undefined. */
  const underRoot = (p: string, root: string): boolean =>
    p === root || p.startsWith(root.endsWith("/") ? root : root + "/");
  /** ~/.pi/efforts allowlist root, judged in the same realpath space as the
   * target: a symlinked home still matches, and a not-yet-created efforts
   * dir falls back to its realpathed parent + basename. */
  const effortsRoot = (): string => realpathish(join(homedir(), ".pi", "efforts"));
  const writeConfinementReason = (
    tool: string,
    abs: string,
    cwd: string | undefined,
    overwrite: boolean,
  ): string | undefined => {
    if (!cwd || !abs) return undefined;
    let root: string;
    try {
      root = realpathSync(cwd);
    } catch {
      root = cwd;
    }
    const real = realpathish(abs);
    if (underRoot(real, effortsRoot())) return undefined; // efforts ledger tree
    if (isTmpAllowPath(real)) return undefined; // tmp scratch trees (user direction 2026-11-19)
    if (!underRoot(real, root))
      return `${tool} '${abs.slice(0, 28)}' → outside the session directory and`;
    if (overwrite)
      return `${tool} '${abs.slice(0, 28)}' → an existing file (overwrite) and`;
    return undefined;
  };
  /** A9: is the absolute path tracked by git? `git ls-files --error-unmatch`
   * answers for one path without listing the repo; per-path session cache,
   * fail-open (no git / not a repo → not tracked → no binding). */
  const vcsTracked = (abs: string): boolean => {
    const hit = vcsTrackedCache.get(abs);
    if (hit !== undefined) return hit;
    let tracked = false;
    try {
      tracked =
        spawnSync(
          "git",
          ["-C", dirname(abs), "ls-files", "--error-unmatch", "--", abs],
          { encoding: "utf8", timeout: 5_000 },
        ).status === 0;
    } catch {
      /* fail open */
    }
    vcsTrackedCache.set(abs, tracked);
    return tracked;
  };
  /** A9/A12b: the paths a bash command writes — redirect/tee targets plus
   * cp/mv/install/rsync destinations, resolved absolute and deduped. The
   * bash write binding and the remembered-approval stat key both key on
   * these. */
  const bashWrittenPaths = (segs: string[], cwd?: string): string[] => {
    const out: string[] = [];
    for (const seg of segs) {
      for (const t of writtenTargetsOf(seg)) out.push(normPath(t, cwd));
      const d = copyTargetOf(seg);
      if (d) out.push(normPath(d, cwd));
    }
    return [...new Set(out)];
  };
  /** A9: WB-equivalent binding check for one bash write target. Mirrors the
   * write lane: certified-coverage stat/hash first, then the last shell
   * write's recorded stat/hash, then the Unread floor for VCS-tracked
   * files. Disproven state is dropped BEFORE blocking so the recommended
   * re-read passes (same loop-avoidance as the write lane). */
  const bashWriteBindingBlock = async (
    abs: string,
    toolCallId: string,
  ): Promise<{ block: true; reason: string } | undefined> => {
    const shown = abs.length > 57 ? `…${abs.slice(-56)}` : abs;
    const prior = coverage.get(abs);
    const bind = bashWriteBinds.get(abs);
    const refStat = prior?.stat ?? bind?.stat;
    const refHash = prior?.hash ?? bind?.hash;
    const now = await snapshot(abs);
    if (
      refStat &&
      now &&
      (refStat.mtimeMs !== now.mtimeMs || refStat.size !== now.size)
    ) {
      coverage.delete(abs); // disproven spans/stat — let the re-read through
      bashWriteBinds.delete(abs);
      return enforce(
        "writeBindingGuard",
        `Anchor Guard (Stale): '${shown}' changed on disk since your last read (your own shell write or an external edit) — re-read it, then re-send.`,
        toolCallId,
      );
    }
    if (refStat && now && refHash) {
      const h = await hashFile(abs);
      if (h && h !== refHash) {
        coverage.delete(abs);
        bashWriteBinds.delete(abs);
        return enforce(
          "writeBindingGuard",
          `Anchor Guard (Stale): '${shown}' changed without mtime/size change (fast write / restored mtime) — re-read before overwriting.`,
          toolCallId,
        );
      }
    }
    if (!prior && !bind && existsSync(abs) && vcsTracked(abs))
      return enforce(
        "writeBindingGuard",
        `Anchor Guard (Unread): '${shown}' is VCS-tracked and was never read this session — inspect the target with an approved bounded read before a shell write.`,
        toolCallId,
      );
    return undefined;
  };

  const confirmDestructive = async (event: ToolCallEvent, ctx: ExtensionContext,
    triggers: (string | undefined)[], paths: string[], shell?: ShellReview, onDispatch?: () => void) => {
    const matches = triggers.filter((trigger): trigger is string => trigger !== undefined);
    if (!matches.length) return;
    // If a third-party override replaces a guarded executor, its tool_call
    // hook alone is too early to safely authorize dispatch in a batch.
    if (typeof pi.getAllTools === "function") {
      const name = event.toolName;
      const stock = name === "bash" || name === "edit" || name === "write";
      const expected = stock ? join(GATE_TREE, "index.ts") : join(GATE_TREE, "..", name, "index.ts");
      const registered = pi.getAllTools().find(tool => tool.name === name)?.sourceInfo.path;
      let guarded = false;
      try { guarded = !!registered && realpathSync(registered) === expected; } catch { /* unknown executor */ }
      if (!guarded) {
        logDecision("block", shell?.command ?? `${name}:${paths[0] ?? ""}`);
        return blockCall("Permission Gate (Destructive): this tool has no verified dispatch guard; it was not run.");
      }
    }
    const reason = await reviewDestructive(event, ctx, matches, paths, shell, presentConsent, onDispatch);
    logDecision(reason ? "block" : "allow", shell?.command ?? `${event.toolName}:${paths[0] ?? ""}`);
    if (reason) return blockCall(reason);
  };

  // R-inj (2026-10-10 session audit): CLI @file args arrive as
  // `<file name="/abs/path">\n…content…\n</file>` blocks in the expanded
  // prompt (cli/file-processor); TUI @paths are literal text — nothing to
  // certify. A block that byte-matches the file on disk certifies whole-file
  // coverage, so R1 blocks re-reads of prompt-injected content exactly like
  // read results. Hint/empty/mismatched blocks certify nothing — err toward
  // allowing (never over-block on unverifiable injections).
  on("before_agent_start", async (event) => {
    // prompt exists only on user-triggered runs (custom messages carry
    // "message", not "prompt" - BeforeAgentStartEvent is a union)
    if (event.messageType !== "user" || typeof event.prompt !== "string") return;
    if (!event.prompt.includes('<file name="')) return;
    for (const m of event.prompt.matchAll(
      /<file name="([^"]+)">([\s\S]*?)<\/file>/g,
    )) {
      const path = normPath(m[1]);
      if (!path) continue;
      // file-processor emits `\n${content}\n` inside the tags — strip exactly
      // one boundary newline each side; content itself is untouched
      const body = m[2].replace(/^\n/, "").replace(/\n$/, "");
      let disk: string;
      try {
        disk = toLF(await readFile(path, "utf8")).replace(/^\uFEFF/, "");
      } catch {
        continue; // unreadable/missing: nothing to certify
      }
      if (disk !== body) continue; // hints, truncation, drift: not verifiably in context
      const snap = await snapshot(path);
      if (snap)
        coverage.set(path, {
          spans: [{ start: 1, end: Infinity }],
          kind: "inject",
          stat: snap,
          // S5 M3: free hash — `disk` was already read for the byte-match
          hash:
            Buffer.byteLength(disk) <= HASH_CAP_BYTES
              ? hashText(disk)
              : undefined,
        });
    }
  });

  // edit: anchor pre-validation first (existence, uniqueness, overlap);
  // only a call that passes is tracked for read-freshness below
  // Turns drive the cadence and loop guards, not operation consent.
  on("before_agent_start", (event) => {
    turn.turnsSeen++;
    // TE1: the ended turn's shape feeds the single-call streak — exactly
    // one call extends it, a batch (or any multi-call turn) resets it
    if (teCallsThisTurn === 1) teSingleStreak += 1;
    else if (teCallsThisTurn > 1) {
      teSingleStreak = 0;
      teWarnedStreak = false;
    }
    teCallsThisTurn = 0;
    // LG1: a new user turn is the loop boundary — churn/error counters reset
    lg1Reset();
    // PH1: a new user turn re-arms the phase label
    turn.turnPhase = "idle";
    turn.phaseNoted = false;
    const options = event?.systemPromptOptions;
    // Native Pi normalizes prompt collections; older/partial event payloads
    // (including the fixture runner) may omit them. Keep turn resets above and
    // add guidance only when the active tool set is known.
    if (options && Array.isArray(options.selectedTools) &&
        options.selectedTools.includes("superbash") && !options.selectedTools.includes("piread") &&
        !options.selectedTools.includes("read") && !options.customPrompt && options.forceSystemPrompt === undefined) {
      const hint = "Read one file per call with head -n 80 path. Do not chain, pipe or redirect reads.";
      const guidelines = (options.toolGuidelines ??= {}).superbash ??= [];
      if (!guidelines.includes(hint)) guidelines.unshift(hint);
    }
  });

  const checkToolCall = async (event: ToolCallEvent, ctx: ExtensionContext) => {
    // TE1: every tool call counts toward the current turn's batch shape
    teCallsThisTurn += 1;
    if (isToolCallEventType("edit", event) || isToolCallEventType("piedit", event)) {
      // S4 fix 3: malformed edit input — explicit block, never an analyzer throw
      if (typeof event.input.path !== "string" || !event.input.path.trim())
        return blockCall(
          "Permission Gate (Malformed): edit call has no path string — re-send the tool call with input.path.",
        );
      const path = normPath(event.input.path, ctx?.cwd);
      const lg1Block = lg1GateMutation(turn, path);
      if (lg1Block) return blockCall(lg1Block);
      if (inGateTree(path)) return controlPlaneBlock(event.toolName);
      const prot = ruleEnabled("destructiveConfirm") ? protectedPathReason("edit", path) : undefined;
      const wc = ruleEnabled("destructiveConfirm") && event.toolName === "piedit"
        ? writeConfinementReason("piedit", path, ctx?.cwd, false) : undefined;
      if ((prot || wc) && (!Array.isArray(event.input.edits) || !event.input.edits.length ||
          !event.input.edits.every(edit => edit && typeof edit.oldText === "string" &&
            edit.oldText.length > 0 && typeof edit.newText === "string") ||
          !statSync(path, { throwIfNoEntry: false })?.isFile()))
        return blockCall("Permission Gate (Malformed): cannot review an invalid edit invocation.");
      // Anchor Guard off: skip validation and coverage registration entirely —
      // the built-in editor's own validation is then the only check.
      const checked = ruleEnabled("editAnchorGuard")
        ? await validateEditAnchors(
            event.input,
            ctx?.cwd,
            coverage.get(path),
            ruleEnabled("editRegionGuard"),
            searchHits.get(path),
          )
        : undefined;
      if (checked && "block" in checked) {
        // S5 M3: the hash disproved the certified spans/stat — drop them, or
        // R1 would block the corrective re-read as a dup-read (deadlock)
        if (checked.stale) coverage.delete(path);
        traceGate({
          ev: "anchor-block",
          rule: checked.rule ?? "editAnchorGuard",
          path,
          reason: checked.reason.slice(0, 200),
          coveredSpans: coverage.get(path)?.spans.length ?? 0,
          callId: event.toolCallId,
        });
        // AG blocks; AG2 is relaxable, so its configured severity decides
        // (2026-10-27: "anchor outside the read window" was 42% of all anchor
        // blocks in live sessions, and the exact-match check still stands).
        const decision = enforce(
          checked.rule ?? "editAnchorGuard",
          checked.reason + agMissHint(path),
          event.toolCallId,
        );
        if (decision) return decision;
      }
      if (prot || wc) {
        // A fuzzy-only anchor cannot show the actual text being replaced.
        // Validate the proposed change independently of optional coverage rules.
        const exact = await validateEditAnchors(event.input, ctx?.cwd, undefined, false, undefined, true);
        if (!exact || "block" in exact || exact.fuzzy)
          return blockCall("Permission Gate (Destructive): cannot review this edit without exact, unique, disjoint anchors.");
        const denied = await confirmDestructive(event, ctx, [prot, wc], [path]);
        if (denied) return denied;
      }
      // a relaxed (warn) AG2 block carries no certified spans to register
      const validated = checked && !("block" in checked) ? checked : undefined;
      // Relaxation A (2026-10-29): a Stale bind whose every anchor matched
      // the CURRENT file exactly passes with a note instead of the Stale
      // warn — the exact match is the binding evidence, the note carries
      // the drift risk. The old coverage still drops (its other spans
      // describe disproven bytes); the edit's own spans re-certify fresh
      // at tool_result.
      if (validated?.staleNote) {
        warnCall(validated.staleNote, event.toolCallId);
        coverage.delete(path);
      }
      pendingEdits.set(event.toolCallId, {
        path,
        spans: validated?.spans,
        firstEditedLine: validated?.firstEditedLine,
        regions: validated?.regions,
        delta: validated?.delta,
        preStat: validated?.preStat,
        fuzzy: validated?.fuzzy,
        kind: "edit",
      });
      return;
    }

    // R1: block a read whose requested window is fully covered by this
    // session's in-context spans (2026-10-05 coverage model).
    // `piread` (native read pipeline, 2026-10-18) shares the read schema —
    // both names get the same read handling so gate protection survives
    // the individual registration.
    if (
      (ruleEnabled("reReadGuard") ||
        ruleEnabled("largeReadGuard") ||
        ruleEnabled("locateFirst") ||
        ruleEnabled("reReadConsume")) &&
      (isToolCallEventType("read", event) ||
        isToolCallEventType("piread", event))
    ) {
      // S4 fix 3: malformed read input — explicit block, never an analyzer throw
      if (typeof event.input.path !== "string" || !event.input.path.trim())
        return blockCall(
          "Permission Gate (Malformed): read call has no path string — re-send the tool call with input.path.",
        );
      const display = String(event.input.path ?? "");
      const path = normPath(display, ctx?.cwd);
      // clamp the path contribution so the reason stays inside the 220c diet cap for any path length or kind
      const shown = display.length > 57 ? `…${display.slice(-56)}` : display;
      // P1: use piread for both text and images when its rule is enabled.
      if (ruleEnabled("nativeReadFirst") && nativeToolActive("piread") && isToolCallEventType("read", event)) {
        return blockCall(
          `Token Economy (Piread-first): use piread for '${shown}' (offset/limit or hits for text) instead of read.`,
        );
      }
      // A literal lookup returns hit positions and context, not a request
      // for the 1..EOF line window implied by missing offset/limit.
      const fused = typeof readHits(event.input) === "string";
      const start = Math.max(
        1,
        typeof event.input.offset === "number" ? event.input.offset : 1,
      );
      const win: LineSpan = {
        start,
        end:
          typeof event.input.limit === "number"
            ? start + event.input.limit - 1
            : Infinity,
      };
      // R1c locate-first: a WIDE window on a path no search has named this
      // session is a guess about where the content sits. C4 (2026-10-26
      // session): "named" covers both argv operands and `path:line:` hits a
      // search PRINTED — and an output-named path is readable only across a
      // reported hit line, which is the rule text itself: read the hit's range.
      // Deliberately narrow: whole-file reads belong to R1b, and windows under
      // LOCATE_MIN_WIN are ordinary targeted reads that must stay frictionless.
      if (
        !fused && ruleEnabled("locateFirst") &&
        win.end !== Infinity &&
        win.end - win.start + 1 >= LOCATE_MIN_WIN &&
        path &&
        !searchedPaths.has(path) &&
        !hitAnchorsWindow(searchHits, path, win) &&
        !coverage.has(path)
      ) {
        const hits = searchHits.get(path);
        const hint = hits ? hitWindowHint(hits) : undefined;
        // 2026-11-12 self-serve (554-refusal churn audit): the old hint had
        // a <term> placeholder and only the basename as target — replaying it
        // credited nothing unless the file sat at the cwd. The exact command
        // below carries the refused path itself as the search target;
        // searchedPathsFrom credits an argv token that exists on disk, so
        // running it satisfies this check and the re-read passes. Budget: the
        // runner's 220c reason diet — one path mention, basename as pattern.
        const quotable =
          /^(?!-)[^\s'"|><;$`=&()]+$/.test(display) && !display.includes("://");
        const reason = hint && hits
            ? `Locate-first: no hit in this ${win.end - win.start + 1}-line window (hits ${hitLinesLabel(hits)}) — piread {path:'${shown}', offset:${hint.offset}, limit:${hint.limit}}. Hits listed above; do not re-search.`
            : quotable
              ? `Locate-first: no search has named this path — run \`rg -n -F '${display.replace(/^.*\//, "")}' ${display}\`, then re-read.`
              : `Locate-first: '${shown}' was never named by a search this session — locate first (\`rg -n -F '<term>' <path>\`), or piread {path, hits:'<term>'}.`;
        if (reason.length <= 220) return blockCall(reason);
        return blockCall(hint && hits
          ? `Locate-first: use the known hit window (offset: ${hint.offset}, limit: ${hint.limit}). Keep the same path; no new search needed.`
          : "Locate-first: search the requested file with piread {path, hits:'<term>'}, then read the matching window.");
      }
      // R1b (2026-10-10 audit; demoted 2026-10-21): a whole read of a large
      // file is a real context cost, but the gate cannot see whether the whole
      // file IS the target (reviewing a module, reading a config end to end).
      // Blocking there traded a certain retry for a speculative saving, so the
      // cost is now recorded and the read proceeds. R1 still blocks genuine
      // duplicate reads, which is the part that is never intentional.
      if (
        !fused && ruleEnabled("largeReadGuard") &&
        (win.end === Infinity || win.end - win.start >= BIG_READ_WIN)
      ) {
        const snap = await snapshot(path);
        if (snap && snap.size > BIG_READ_BYTES) {
          const r = enforce(
            "largeReadGuard",
            `Token Economy (Big read): '${shown}' is ~${Math.round(snap.size / 1024)}KB — target it with the piread tool ({path, hits:'<symbol>'}, or rg the symbol then {offset, limit} ≤${BIG_READ_WIN} lines).`,
          );
          if (r) return r;
        }
      }
      const prior = coverage.get(path);
      // block tier keyed to its own rule (2026-11-04): the read-family wrap
      // above runs when ANY sibling rule is on; R1 must respect its own key.
      if (!fused && ruleBlocks("reReadGuard") && path && prior && coversAll(prior.spans, win)) {
        // freshness: only block while mtime+size still match the certified snapshot —
        // any external change (bash, IDE, git) shows up in stat without guessing
        // from command text; missing baseline or stat failure allows the re-read
        const now = path ? await snapshot(path) : undefined;
        if (
          now &&
          prior.stat &&
          now.mtimeMs === prior.stat.mtimeMs &&
          now.size === prior.stat.size
        ) {
          // 2026-10-11: report the span CONTAINING the requested window —
          // spans[0]..spans[last] overstated coverage when the union has gaps
          const sp =
            prior.spans.find(
              (s) => s.start <= win.start && win.start <= s.end,
            ) ?? prior.spans[0];
          const lo = sp.start;
          const hi = sp.end;
          const next = hi === Infinity
            ? "Reuse the earlier result."
            : `Reuse the earlier result, or start at offset ${hi + 1} for later lines.`;
          return blockCall(
            `Token Economy (Re-read): ${lo === hi ? `line ${lo}` : `lines ${lo}–${hi === Infinity ? "EOF" : hi}`} of '${shown}' already in context. ${next}`,
          );
        }
        coverage.delete(path); // changed on disk (or no baseline) — the read is legitimate
      }
      // R1x error tier (2026-10-26 revival): block a read whose REQUESTED
      // window re-fetches >=50% certified lines. At the shipped warn severity
      // this never blocks — the note rides the read's tool_result instead
      // (handler below). pendingReads catches the same-batch batch-slip: a
      // sibling read of the same path fired before any result certified it.
      if (!fused && ruleBlocks("reReadConsume") && path && win.end !== Infinity) {
        const cov = coverage.get(path);
        let covLines = 0;
        if (cov) {
          const now = await snapshot(path);
          if (
            now &&
            cov.stat &&
            (now.mtimeMs !== cov.stat.mtimeMs || now.size !== cov.stat.size)
          ) {
            coverage.delete(path); // stale stat — the re-read is legitimate
          } else {
            covLines = overlapLines(cov.spans, win);
          }
        }
        let pendLines = 0;
        for (const pr of pendingReads.values())
          if (pr.path === path && !pr.fused)
            pendLines = Math.max(pendLines, overlapLines([pr.win], win));
        const frac = Math.max(covLines, pendLines) / (win.end - win.start + 1);
        if (frac >= R1X_OVERLAP) {
          const location = `~${Math.round(frac * 100)}% of lines ${win.start}–${win.end} of '${shown}'`;
          const next = pendLines > covLines
            ? "are in a pending read. Wait for its result."
            : "are already in context. Reuse them or request unread lines.";
          return blockCall(`Token Economy (Re-read): ${location} ${next}`);
        }
      }
      pendingReads.set(event.toolCallId, {
        path,
        win,
        // fused locate+read call: certification runs off the structured
        // `details.locate` field, never the rendered line count
        fused,
      });
    }

    // WC (2026-11-07 audit, MED): piwrite joins the write-kind lane — same
    // malformed check, protected-prefix confirm, WB binding, and coverage
    // bookkeeping as the built-in name (the piread/piedit doctrine), plus the
    // WC confinement confirm below. isToolCallEventType matches the exact
    // tool name, so the native name rides alongside it.
    if (isToolCallEventType("write", event) || event.toolName === "piwrite") {
      // S4 fix 3: malformed write input — explicit block, never an analyzer throw
      if (typeof event.input.path !== "string" || !event.input.path.trim())
        return blockCall(
          "Permission Gate (Malformed): write call has no path string — re-send the tool call with input.path.",
        );
      // P3 (2026-11-05): piwrite-first. Built-in `write` is blocked so the
      // native pipeline (same schema — path + content, copied verbatim from
      // the built-in's definition) runs; piwrite is a one-shot spawn with
      // the content piped over stdin, never argv. Skipped when the extension
      // is not loaded — an absent `piwrite` means the user chose the
      // built-in tool, and blocking `write` would strand the agent. The
      // rule's own severity is the switch.
      if (ruleEnabled("nativeWriteFirst") && isToolCallEventType("write", event))
        return blockCall(
          "Token Economy (Piwrite-first): use the piwrite tool (piwrite {path, content}) instead of write.",
        );
      const path = normPath(event.input.path, ctx?.cwd);
      const lg1Block = lg1GateMutation(turn, path);
      if (lg1Block) return blockCall(lg1Block);
      if (inGateTree(path)) return controlPlaneBlock(event.toolName);
      const prot = ruleEnabled("destructiveConfirm") ? protectedPathReason("write", path) : undefined;
      // Use configured WB, not /yolo's effective WB severity, for overwrite fallback.
      const wc = ruleEnabled("destructiveConfirm") && event.toolName === "piwrite"
        ? writeConfinementReason("piwrite", path, ctx?.cwd,
            existsSync(path) && config.severity.writeBindingGuard === "off") : undefined;
      if (prot || wc) {
        const stat = statSync(path, { throwIfNoEntry: false });
        if (typeof event.input.content !== "string" || (stat && !stat.isFile()))
          return blockCall("Permission Gate (Malformed): cannot review an invalid write invocation.");
      }
      // S5 M1+M3+M2 (2026-10-16): write binding (spec §5.1–§5.3), keyed as WB
      // (2026-11-04: every rule configurable — this fired unconditionally
      // before). A blind full overwrite silently reverts external changes —
      // the worst failure class — so writes to EXISTING files bind like
      // edits: stat drift since the last certified read blocks Stale;
      // same-stat content drift blocks through the hash chain (drop coverage
      // on that block, or R1 would block the corrective re-read); a
      // never-read existing file blocks Unread (one targeted read is the
      // cheap recovery). New/deleted files pass — nothing to bind; missing
      // stat/hash fails open throughout. Severity is `writeBindingGuard`:
      // off skips the binding, warn notes the write result, error blocks.
      if (ruleEnabled("writeBindingGuard")) {
        const display = String(event.input.path ?? "");
        const shown = display.length > 57 ? `…${display.slice(-56)}` : display;
        const prior = coverage.get(path);
        if (prior) {
          const now = await snapshot(path);
          if (
            prior.stat &&
            now &&
            (prior.stat.mtimeMs !== now.mtimeMs || prior.stat.size !== now.size)
          ) {
            // Drop the disproven spans BEFORE blocking: the file changed under
            // us (our own sed/superbash write, or an external edit), so the
            // certified window no longer describes this file. Keeping it would
            // re-block the edit even after the recommended re-read, turning a
            // one-shot recovery into a loop.
            coverage.delete(path);
            const r = enforce(
              "writeBindingGuard",
              `Anchor Guard (Stale): '${shown}' changed on disk since your last read (your own shell write or an external edit) — re-read it, then re-send.`,
              event.toolCallId,
            );
            if (r) return r;
          }
          if (prior.stat && now && prior.hash) {
            const h = await hashFile(path);
            if (h && h !== prior.hash) {
              coverage.delete(path); // disproven spans/stat — let the re-read through
              const r = enforce(
                "writeBindingGuard",
                `Anchor Guard (Stale): '${shown}' changed without mtime/size change (fast write / restored mtime) — re-read before overwriting.`,
                event.toolCallId,
              );
              if (r) return r;
            }
          }
        } else {
          let exists = false;
          try {
            await lstat(path);
            exists = true;
          } catch {
            /* ENOENT: creating a new file — nothing to bind */
          }
          if (exists) {
            // 2026-11-22 (harness-watch misfire): at warn the write RUNS and
            // its result certifies spans 1–EOF, so the block-tier remedy
            // ("read it before overwriting") prescribes a read R1 then
            // refuses as a duplicate — a guard-vs-guard deadlock. Warn
            // teaches post-hoc: name what happened, say the new content is
            // in context, defer the read to the next overwrite.
            const r = enforce(
              "writeBindingGuard",
              ruleBlocks("writeBindingGuard")
                ? `Anchor Guard (Unread): '${shown}' exists but was never read this session — read it before overwriting.`
                : `Anchor Guard (Overwrite-unread): '${shown}' was overwritten without a read this session — unseen content was replaced; the new content is in context, so do not re-read; read before the next overwrite.`,
              event.toolCallId,
            );
            if (r) return r;
          }
        }
      }
      const denied = await confirmDestructive(event, ctx, [prot, wc], [path]);
      if (denied) return denied;
      // whole file content is in context after a write — every window overlaps it
      pendingEdits.set(event.toolCallId, {
        path,
        spans: [{ start: 1, end: Infinity }],
        kind: "write",
        // A12c: re-realpath at the result; undefined skips the check
        realExpected: prot || wc ? realpathish(path) : undefined,
      });
    }

    if (!isBashKind(event)) return;
    const cmd = (event.input as { command?: unknown }).command;
    // S4 fix 3: malformed bash input — a missing/non-string command never
    // reaches the analyzers (splitSegments would throw → fail-open wrap)
    if (typeof cmd !== "string" || cmd.trim() === "")
      return blockCall(
        "Permission Gate (Malformed): bash call has no command string — re-send the tool call with input.command.",
      );
    // R11: circling — repeated failures with nothing landed since the streak began
    const r11 = failureLoopGate();
    if (r11) return r11;
    // P2 (2026-10-18): superbash-first. Built-in `bash` is blocked so the native
    // pipeline (same schema, full bash-kind rule set — H1/R10/destructive/
    // toolchain) runs; superbash has no built-in fallback, so a broken binary is a
    // tool error, not a silent downgrade. Skipped when the extension is not
    // loaded — an absent `superbash` means the user chose the built-in tool, and
    // blocking `bash` would strand the agent. The rule's own severity is the
    // switch.
    if (ruleEnabled("nativeBashFirst") && event.toolName === "bash" && nativeToolActive("superbash"))
      return blockCall(
        "Token Economy (superbash-first): use the superbash tool (superbash {command, timeout}) for shell work instead of bash.",
      );
    pendingBashFull.set(event.toolCallId, cmd);

    // Re-block (2026-10-08 extensions audit): the audit's one RETRY-SAME case
    // re-sent a blocked `git clone + git log` verbatim — twice — because the
    // second block just repeated the original reason, giving the model no
    // signal that the re-send itself was the mistake. Escalate instead.
    // 2026-10-08 B1 fix: an edit/write since the block invalidates the
    // re-send pattern the same way it legitimizes an R10 verify re-run —
    // command-shape rules still re-block on their own check if they apply.
    // Short window: the pattern is an immediate re-send; a different block
    // in between naturally re-arms the original rule.
    if (
      ruleEnabled("reblockEscalation") &&
      turn.lastBlockedBash &&
      turn.lastBlockedBash.cmd === cmd &&
      turn.lastBlockedBash.mut === turn.mutationSeq &&
      Date.now() - turn.lastBlockedBash.ts < REBLOCK_WINDOW_MS
    ) {
      return blockCall(
        `Token Economy (Re-block): this exact command was blocked ${Math.round((Date.now() - turn.lastBlockedBash.ts) / 1000)}s ago ` +
          `(${turn.lastBlockedBash.family}) — that reason still applies. Change the command per it; a verbatim re-send only gets blocked again.`,
      );
    }

    // split into segments; each checked independently (quote-aware — a quoted
    // ';' is part of the command, not a separator). normalizeSegment strips env
    // prefixes and git global flags once, here, and the SAME normalized
    // segments feed R9, destructive, and the /tmp write-target recording
    // (2026-10-11: destructive judged the raw segment, so `git -C . push` skipped
    // the confirm while R9 caught `git -C x commit`)
    const rawSegs = splitSegments(cmd);
    const normSegs = rawSegs.map(normalizeSegment);

    const planted = normSegs.flatMap(tmpWriteTargetsOf);

    for (const seg of normSegs) {
      // R9: commit message must follow the commitlint conventional pattern
      if (ruleEnabled("commitMessageLint") && /^git commit\b/.test(seg)) {
        const lint = validateCommitMessages(seg);
        if (lint) return blockCall(lint);
      }
    }

    // TC1/TC2/SS1/SS2/SS3/PB1 (2026-10-13 audit; demoted 2026-10-21): toolchain
    // pins + search hygiene encode a PREFERENCE, not a safety property — a
    // pnpm reponame or an `rg` vs `grep` choice cannot be judged by the gate from
    // a command string alone, and a block there costs a whole retry for a
    // convention the caller may have already considered, then let the
    // command run.
    const isDarwin = process.platform === "darwin";
    for (const seg of normSegs) {
      const tc = toolchainCheck(seg, cmd, ctx?.cwd, {
        pnpm: ruleEnabled("toolchainPnpm"),
        node: ruleEnabled("toolchainNode"),
      });
      if (tc) {
        const r = enforce(tc.startsWith("Toolchain (pnpm)") ? "toolchainPnpm" : "toolchainNode", tc);
        if (r) return r;
      }
      const sc = searchCheck(seg, isDarwin, {
        scope: ruleEnabled("searchScope"),
        portability: ruleEnabled("searchPortability"),
        midPipe: ruleEnabled("searchMidPipe"),
        findFirst: ruleEnabled("findFirst"),
        replaceFlag: ruleEnabled("searchReplaceFlag"),
      });
      if (sc) {
        const key = sc.startsWith("Search (Scope)")
          ? "searchScope"
          : sc.startsWith("Search (Mid-pipe)")
            ? "searchMidPipe"
            : sc.startsWith("Search (fd-first)")
              ? "findFirst"
              : sc.startsWith("Search (rg -r)")
                ? "searchReplaceFlag"
                : "searchPortability";
        const r = enforce(key, sc, event.toolCallId);
        if (r) return r;
      }
    }

    // SE1 (2026-10-28): `|| true` swallows failure exit codes — command-level
    // check (splitSegments splits on `||`, so no segment carries the shape).
    // Warn by default; the reason rides the tool result as a note.
    const sw = swallowCheck(cmd);
    if (sw) {
      const r = enforce("errorSwallow", sw, event.toolCallId);
      if (r) return r;
    }
    const rb = readerBypassCheck(cmd, ctx?.cwd);
    if (rb) {
      const active = pi.getActiveTools?.();
      const hasReader = !active || active.includes("piread") || active.includes("read");
      const allowedWindow = !hasReader && boundedShellRead(cmd, ctx?.cwd);
      if (!allowedWindow) {
        const hint = !hasReader
          ? "Hygiene (Reader-bypass): use a standalone head -n 80 path call on one regular project file. No chains, pipes or redirection. For other reads, opt in to a reader."
          : !nativeToolActive("piread") && active?.includes("read")
            ? "Hygiene (Reader-bypass): use the active read tool with a bounded offset and limit."
            : ruleBlocks("readerBypass") ? readerWindowHint(cmd, ctx?.cwd) : undefined;
        const r = enforce("readerBypass", hint ?? rb, event.toolCallId);
        if (r) return r;
      }
    }

    // Keep detection separate from consent. Collect all triggers and known
    // targets, then present the effective command after all hard vetoes.
    const bashSettings = event.toolName === "bash" ? pi.getSettings?.() : undefined;
    const shell = effectiveBashCommand(cmd, bashSettings?.shellCommandPrefix);
    const reviewRaw = shell === cmd ? rawSegs : splitSegments(shell);
    const reviewSegs = shell === cmd ? normSegs : reviewRaw.map(normalizeSegment);
    const triggers: string[] = [];
    const yoloInstall = yoloActive() && !process.env.PI_SUBAGENT_NAME;
    const reviewTargets = new Set<string>();
    let shellCwd = ctx?.cwd || process.cwd();
    for (const [i, seg] of reviewSegs.entries()) {
      const targets = bashWrittenPaths([seg], shellCwd);
      const removalTargets = literalRemovalTargetsOf(seg).map(path => normPath(path, shellCwd));
      if (targets.some(inGateTree) || removalTargets.some(inGateTree)) return controlPlaneBlock(event.toolName);
      for (const path of [...targets, ...removalTargets]) reviewTargets.add(path);
      if (ruleEnabled("destructiveConfirm")) {
        if (segmentDestructive(seg) && !(yoloInstall && isYoloInstall(reviewRaw[i])))
          triggers.push(`destructive shell segment ${i + 1}`);
        if (protectedWrittenTargetOf(seg, shellCwd) || protectedCopyTargetOf(seg, shellCwd))
          triggers.push(`protected target in shell segment ${i + 1}`);
        if (process.env.PI_SUBAGENT_NAME && targets.some((t) => writeConfinementReason(
          event.toolName, t, ctx?.cwd, existsSync(t) && config.severity.writeBindingGuard === "off")))
          triggers.push(`worker write confinement in shell segment ${i + 1}`);
      }
      shellCwd = effectiveCwd([seg], shellCwd, normPath) ?? shellCwd;
    }
    const hit = ruleEnabled("destructiveConfirm") && executesRecordedTmpTarget(reviewSegs,
      new Set([...tmpWriteTargets, ...planted]));
    if (hit) {
      triggers.push("write-then-execute");
      reviewTargets.add(hit);
    }

    // A9 (2026-11-18 audit): write-binding parity for the bash lane —
    // REDIRECT/TEE (and copy-destination) targets that are VCS-tracked or
    // session-covered bind exactly like write-tool targets (the WB pattern
    // in the write lane above, same rule key/severity): stat/hash drift
    // since the certified read (or the last shell write) blocks Stale, a
    // never-read existing tracked file blocks Unread. Untracked scratch
    // and new files stay free; missing stat/hash fails open throughout.
    const boundWrites = ruleEnabled("writeBindingGuard") ? bashWrittenPaths(normSegs, ctx?.cwd) : [];
    for (const target of boundWrites) {
      const r = await bashWriteBindingBlock(target, event.toolCallId);
      if (r) return r;
    }

    // R10 (2026-10-06 audit; rekeyed 2026-10-07): identical re-run guard — the
    // SAME command (fd-merges like 2>&1 stripped, whitespace collapsed) re-run
    // with no intervening edit/write re-sends output already in context (gh run
    // list double-polls 31 s apart, identical vitest re-runs). Keyed on the full
    // command, not a pipe-truncated base — base keys collided every command
    // sharing a preamble (`nvm use` keyed four different test runs, `KEY=$(…)`
    // keyed different curls, heredoc `cat > f` truncated to base `cat`) and
    // taught token-level escapes (block-impact audit: compliance 0.06, mean net
    // −1.83; Hermes-agent #18076 converges on identical name+args keying).
    // Watchers and retries of failed runs are exempt; the run is recorded on
    // tool_result.
    const base = cmd
      .replace(/\b\d>&\d\b\s?/g, " ")
      .replace(/\s+/g, " ")
      .trim(); // \b: '2>&1' at command start strips too
    const watcher =
      /(^|\s)(watch|sleep)\b/.test(base) ||
      /(^|\s)tail\s+(-[a-zA-Z]*[fF])/.test(base) ||
      /--watch\b/.test(base);
    const prior = turn.lastBashRun.get(base);
    if (
      ruleEnabled("rerunGuard") &&
      prior &&
      !prior.failed &&
      !watcher &&
      prior.mut === turn.mutationSeq &&
      Date.now() - prior.ts < RERUN_WINDOW_MS
    ) {
      // R10 (demoted 2026-10-21): an unchanged re-run usually duplicates output,
      // but "usually" is not "always" — the mutation window misses changes made
      // by a subagent, another tool, or a watcher the gate does not track.
      // Record it and let it run; R1 catches the actual duplicate output.
      const r = enforce(
        "rerunGuard",
        `Token Economy (Re-run): '${base.slice(0, 60)}' ran ${Math.round((Date.now() - prior.ts) / 1000)}s ago, no ` +
          `edit/write since — output already in context. Re-run only after a change. Poll: 'sleep N && cmd'. Batch independent calls in one turn.`,
      );
      if (r) return r;
    }
    const creditDispatch = () => {
      for (const target of planted) tmpWriteTargets.add(target);
      if (ruleEnabled("locateFirst")) recordSearchedPaths(normSegs, ctx?.cwd);
    };
    if (triggers.length) {
      if ("timeout" in event.input && (typeof event.input.timeout !== "number" ||
          !Number.isFinite(event.input.timeout) || event.input.timeout <= 0 || event.input.timeout * 1000 > 2_147_483_647))
        return blockCall("Permission Gate (Malformed): cannot review an invalid shell timeout.");
      const denied = await confirmDestructive(event, ctx, triggers, [...reviewTargets],
        { command: shell, executable: bashSettings?.shellPath }, creditDispatch);
      if (denied) return denied;
    } else creditDispatch();
    if (boundWrites.length) pendingBashWrites.set(event.toolCallId, boundWrites);
    pendingBash.set(event.toolCallId, base);
    // View-command credit (2026-10-29): parse the call, credit at result —
    // a single-file view whose output maps 1:1 onto file lines. Regular
    // files only (a directory operand errors and prints nothing creditable).
    if (ruleEnabled("bashViewCredit")) {
      const view = viewCommandOf(cmd, ctx?.cwd, normPath, existsSync);
      if (view && statSync(view.path, { throwIfNoEntry: false })?.isFile())
        pendingViews.set(event.toolCallId, view);
    }
    // R1c: remember which paths this command targeted, so a later wide read of
    // one counts as a located lookup rather than a guess.
    if (ruleEnabled("locateFirst")) {
      // C4 (2026-10-26 session): argv operands never credit files a search
      // merely PRINTS — remember the effective cwd (session cwd advanced by
      // `cd <dir> &&` prefixes inside the command) so the tool_result
      // handler can resolve the relative `path:line:` forms rg prints.
      const search = normSegs.some(isSearchSegment);
      if (search || normSegs.some(enumeratesPaths)) {
        // enumeration rows (`wc -l`) name files too; a search whose output has
        // no path prefix (rg/awk/sed on ONE file) anchors by bare `NN:` lines.
        // The sole operand must be a regular file — `rg foo src/` names a
        // directory, and crediting bare lines to it would credit everything.
        const targets = search
          ? searchedPathsFrom(normSegs, ctx?.cwd, normPath, existsSync)
          : [];
        // 2026-10-28: a compound (`echo hdr; rg A <f>; echo hdr;
        // rg B <f>`) lists the SAME file once per search segment — without the
        // dedupe the length-2 list defeated singleFile and the bare NN: lines
        // rg printed certified nothing. Two searches of one file name one file.
        const sole = [...new Set(targets)];
        const soleFile =
          sole.length === 1 &&
          statSync(sole[0], { throwIfNoEntry: false })?.isFile() === true;
        pendingSearchCalls.set(event.toolCallId, {
          cwd: effectiveCwd(normSegs, ctx?.cwd, normPath),
          singleFile: soleFile ? sole[0] : undefined,
        });
      }
    }
    return;
  };
  on("tool_call", async (event, ctx) => {
    const result = await autopilot.guard(event, ctx, () => checkToolCall(event, ctx));
    if (result?.block && result.reason) lastBlock = result.reason;
    return result;
  });

  const finalBudgetEnabled = process.env.PI_FINAL_TOOL_BUDGET === "1";
  function scopedBudget(event: ToolResultEvent) {
    if (!finalBudgetEnabled) return;
    const rule = isBashKind(event) ? "outputCap" : "readOutputCap";
    if (ruleEnabled(rule)) return resultBudget(event);
  }
  const queuedNotes = new WeakMap<ToolResultEvent, string[]>();
  function resultNotice(event: ToolResultEvent, note: string) {
    if (scopedBudget(event)) {
      const notes = queuedNotes.get(event) ?? [];
      notes.push(note);
      queuedNotes.set(event, notes);
      return;
    }
    if (!finalBudgetEnabled && event.toolName === "superbash" && isRustCompressed(event)) {
      // Native selected diagnostics, recovery, and exit status together. Keep
      // late notices out if they would take that preview over H1's ceiling.
      return admitResultNotice(event, note, { bytes: BASH_CAP_BYTES, lines: BASH_CAP_LINES });
    }
    return { content: [...event.content, { type: "text" as const, text: note }] };
  }

  // Finalize the body before read/view/search bookkeeping. Later output
  // shaping queues notices via resultNotice. The last result handler admits
  // them against the whole body, without changing any certified source lines.
  on("tool_result", async (event) => {
    const budget = scopedBudget(event);
    if (!budget) return;
    const read = !isBashKind(event);
    const compressed = isRustCompressed(event);
    if (!read && !compressed && !pendingViews.has(event.toolCallId) && !blockFamilyOf(event) && ruleEnabled("outputScrub"))
      scrubBashText(event.content, event.input?.command);
    const bounded = boundResultBody(event, budget, read);
    const patch = bounded && { content: bounded.content, structuredContent: bounded.structuredContent };
    const details = (event.details ?? {}) as Parameters<typeof finalReadVisibility>[1] & {
      locate?: unknown; broadRead?: unknown;
    };
    if (!read) return patch && { ...patch, details: {
      ...details, budgetPrefixLines: bounded.prefixLines,
      ...(bounded.recoveryPath ? { fullOutputPath: bounded.recoveryPath } : {}),
    } };
    if (event.isError || event.content.some((b) => b.type === "image")) return patch;
    const pending = pendingReads.get(event.toolCallId);
    const start = Number.isSafeInteger(event.input?.offset) ? Math.max(1, Number(event.input?.offset)) : 1;
    const limit = event.input?.limit;
    const win = pending?.win ?? { start, end: typeof limit === "number" && limit > 0 ? start + limit - 1 : Infinity };
    const structuredRead = typeof readHits(event.input ?? {}) === "string" ||
      Object.hasOwn(details, "locate") || Object.hasOwn(details, "broadRead");
    if (!bounded && structuredRead) return;
    const finalRead = structuredRead ? { windows: [], complete: false }
      : finalReadVisibility(event.content, details, win, bounded?.prefixLines);
    return { ...patch, details: { ...details, finalRead } };
  });

  // R1c/C4 hit seeding (2026-10-27 research/gate-locate-first-seed.md): on the
  // result of an rg-family command, credit the files its output names,
  // anchored to the hit lines it reported — the block message's own promise
  // ("a search has named") finally covers what searches print. Registered
  // BEFORE the H1 cap so parsing sees raw result text (scrub/cap mutate the
  // content in place); non-blocking by design. Fail-closed: only results whose
  // toolCall passed isSearchSegment are parsed (an `echo <path>` result never
  // seeds) and every candidate path must exist (searchHitsFrom).
  on("tool_result", async (event) => {
    const call = pendingSearchCalls.get(event.toolCallId);
    if (!call) return;
    pendingSearchCalls.delete(event.toolCallId);
    if (!ruleEnabled("locateFirst")) return;
    const retained = (event.details as { budgetPrefixLines?: number } | undefined)?.budgetPrefixLines;
    const body = resultText(event.content);
    const text = retained === undefined ? body : body.split("\n", retained).join("\n");
    for (const [p, lines] of searchHitsFrom(
      text,
      call.cwd,
      normPath,
      existsSync,
      call.singleFile,
    )) {
      const cur = searchHits.get(p);
      if (!cur) searchHits.set(p, lines);
      else for (const l of lines) cur.add(l);
    }
  });

  // View-command span credit (2026-10-29): the printed lines of a
  // single-file view (head/tail/sed -n N,Mp/cat) enter context like a read
  // window — certify them so a later edit anchored on them skips the forced
  // re-read (Claude Code parity). SE2 blocks those readers at error, so this
  // credit matters when SE2 sits at warn/off; it also keeps the spans of a
  // view whose note the model saw. Registered before the H1 cap like the
  // searchHits handler; clamped to the H1-visible line budget so capped-off
  // lines never certify. Stat-only, like plain reads (spec §7 R2).
  on("tool_result", async (event) => {
    const view = pendingViews.get(event.toolCallId);
    if (!view) return;
    pendingViews.delete(event.toolCallId);
    if (event.isError) return;
    let text = (event.content ?? [])
      .map((b) => (b as { text?: unknown }).text)
      .filter((t): t is string => typeof t === "string")
      .join("\n");
    if (text.endsWith("\n")) text = text.slice(0, -1);
    const retained = (event.details as { budgetPrefixLines?: number } | undefined)?.budgetPrefixLines;
    if (scopedBudget(event) && isRustCompressed(event)) return;
    const visible = retained ?? visibleLineCount(text);
    if (visible <= 0) return;
    if (view.headerSpan) {
      // outline --show: first line "start-end kind name"; oversized spans
      // carry "... omitted N lines (lines A-B) ..." — only printed body
      // lines certify (head run clamped to what was actually seen).
      const m = /^(\d+)-(\d+) \S+ /.exec(text);
      if (!m) return;
      const sStart = Number(m[1]);
      const sEnd = Number(m[2]);
      if (!(sEnd >= sStart && sStart >= 1)) return;
      const om = /\.\.\. omitted \d+ lines \(lines (\d+)-(\d+)\) \.\.\./.exec(text);
      const bodyLines = visible - 1 - (om ? 1 : 0);
      if (bodyLines <= 0) return;
      const snap = await snapshot(view.path);
      if (!snap) return;
      const end = Math.min(
        om ? Number(om[1]) - 1 : sEnd,
        sStart + bodyLines - 1,
      );
      if (end >= sStart)
        certify(coverage, view.path, { start: sStart, end }, "read", snap);
      return;
    }
    let start = view.from;
    if (view.last !== undefined) {
      // tail -n K: the printed lines are the file's LAST K — map through
      // the current line count (over-cap files skip the credit: mapping a
      // tail through a multi-MB read costs more than the re-read it saves)
      const total = await countFileLines(view.path);
      if (!total || total <= 0) return;
      start = Math.max(1, total - view.last + 1);
    }
    const end = Math.min(start + visible - 1, view.to);
    if (end < start) return;
    const snap = await snapshot(view.path);
    if (!snap) return;
    certify(coverage, view.path, { start, end }, "read", snap);
  });

  // H1 cap handler (2026-10-08) — registered BEFORE the bookkeeping handler
  // below so the pendingBash* maps still identify the call; handlers compose,
  // and this one's RETURN value overlays the truncated content onto what the
  // model sees while bookkeeping (R10 records, Re-block arming) still runs.
  on("tool_result", async (event) => {
    // Blocked calls never reach tool_result; completed ones do and get
    // capped below. The gate's own synthesized block results are the
    // only tool_results that pass through untouched.
    if (
      !pendingBashFull.has(event.toolCallId) &&
      !pendingBash.has(event.toolCallId)
    )
      return;
    // 2026-10-11: failing commands are capped too (verified: pi's bash tool
    // sets isError on non-zero exit — test/tsc floods were the largest
    // error outputs and sailed through uncapped). Only the gate's own
    // synthesized block results pass through untouched.
    if (finalBudgetEnabled || blockFamilyOf(event)) return;
    // 2026-10-22 native-pass-through: superbash's Rust Tier-1 engine already pruned
    // this result to the model-visible budget (2 KB / 40 lines) with
    // diagnostic-aware windows. Running the scrub + H1 cap on top would re-cut
    // the rescued error/stack lines. Detect the compression signal and pass it
    // through raw.
    if (isRustCompressed(event)) return;
    // 2026-10-13 output scrub (rtk-optimizer principles): ANSI strip +
    // test/build aggregation runs first, in place; the H1 cap below then
    // truncates/elides whatever is left. Failures/errors always survive.
    if (ruleEnabled("outputScrub")) scrubBashText(event.content ?? [], event.input?.command);
    if (!ruleEnabled("outputCap")) return;
    return capBashOutput(event);
  });

  // H1b read cap (2026-10-21) — reads had no post-cap: superbash/bash get H1's
  // 40/2KB, but a piread/read window rode straight into context (audit: piread
  // median 1.6KB, p90 8.5KB, max 40KB). Registered as its own tool_result
  // handler so it applies to piread AND the built-in read uniformly, and
  // independent of the coverage bookkeeping below. Skipped for images and for
  // the gate's own synthesized blocks; non-blocking (overlay only).
  on("tool_result", async (event) => {
    if (finalBudgetEnabled || !ruleEnabled("readOutputCap")) return;
    if (event.toolName !== "read" && event.toolName !== "piread") return;
    if (blockFamilyOf(event)) return;
    if (
      (event.content ?? []).some(
        (b) => (b as { type?: unknown })?.type === "image",
      )
    )
      return; // images are not text — the built-in already size-checks them
    return capReadOutput(event);
  });

  on("tool_result", async (event) => {
    const read = pendingReads.get(event.toolCallId);
    if (read !== undefined) {
      pendingReads.delete(event.toolCallId);
      if (event.isError || !read.path) return;
      const content: unknown[] = event.content ?? [];
      // image result: whole file in context — no continuation windows exist
      if (content.some((b) => (b as { type?: unknown })?.type === "image")) {
        coverage.set(read.path, {
          spans: [{ start: 1, end: Infinity }],
          kind: "read",
          stat: await snapshot(read.path),
        });
        return;
      }
      // certify the ACTUAL returned lines — requested offset/limit lie at
      // EOF edges and on 2000-line/50KB truncation
      const snap = await snapshot(read.path);
      // R1x: capture the pre-read coverage — the overlap note must measure
      // against what was in context BEFORE this read's own certification.
      const r1xPrior = coverage.get(read.path);
      const details = (
        event as {
          details?: {
            truncation?: { outputLines?: unknown; truncated?: unknown };
            compaction?: {
              strategy?: unknown;
              omittedChars?: unknown;
              omissions?: CompactionOmission[] | null;
            } | null;
            locate?: unknown;
            broadRead?: unknown;
            finalRead?: unknown;
          };
        }
      ).details;
      if (details && Object.hasOwn(details, "finalRead")) {
        const spans = finalReadCoverage(details.finalRead, read.win);
        for (const span of spans) certify(coverage, read.path, span, "read", snap);
        const visible = spans.some((span) => span.end === Infinity)
          ? finalReadCoverage({ ...(details.finalRead as object), complete: false }, read.win)
          : spans;
        if (!read.fused && ruleEnabled("reReadConsume") && r1xPrior?.stat && snap &&
            r1xPrior.stat.mtimeMs === snap.mtimeMs && r1xPrior.stat.size === snap.size) {
          const lines = visible.reduce((n, span) => n + span.end - span.start + 1, 0);
          const overlap = visible.reduce((n, span) => n + overlapLines(r1xPrior.spans, span), 0);
          if (lines > 0 && overlap > 0 && overlap / lines >= R1X_OVERLAP) {
            const shown = read.path.length > 57 ? `…${read.path.slice(-56)}` : read.path;
            return resultNotice(event, `Token Economy (Re-read): ${Math.round(overlap / lines * 100)}% of the ${lines} lines just read from '${shown}' were already in context — act on them or aim the next window at unread lines.`);
          }
        }
        return;
      }
      const trunc = details?.truncation;
      // Head-tail compaction kept only the head and tail of the body; the
      // elided middle never entered context, so it must stay uncertified. A
      // whole-file request used to certify 1..Infinity regardless, which made
      // the omitted middle unreadable for the rest of the session.
      const compaction = details?.compaction;
      const omissions = compaction?.omissions ?? undefined;
      const elided =
        !!compaction &&
        compaction.strategy !== "none" &&
        typeof compaction.omittedChars === "number" &&
        compaction.omittedChars > 0;
      // Fused locate+read (structured locate path): the result's
      // `details.locate` names the exact windows the tool rendered — certify
      // those spans, record the complement over totalLines as unread gaps,
      // and seed the search-hit store with the reported hit lines (one
      // source of truth with search-output seeding, no rendered-text
      // sniffing). The rendered body mixes window headers and hit markers,
      // so the window math below would mis-certify — a bare fused call
      // reads as whole-file. A miss or malformed payload certifies nothing
      // (fail closed).
      if (read.fused || (details && Object.hasOwn(details, "locate"))) {
        const located = locateReadCoverage(details?.locate);
        if (located) {
          for (const s of located.spans)
            certify(coverage, read.path, s, "read", snap);
          if (located.spans.length > 0)
            recordGaps(coverage, read.path, located.gaps);
          const hitLines = (details?.locate as { hits?: unknown } | null)
            ?.hits;
          if (ruleEnabled("locateFirst") && Array.isArray(hitLines)) {
            const seed = searchHits.get(read.path) ?? new Set<number>();
            for (const h of hitLines)
              if (typeof h === "number" && Number.isInteger(h) && h >= 1)
                seed.add(h);
            if (seed.size > 0) searchHits.set(read.path, seed);
          }
        }
        return;
      }
      // Broad-profile text is not self-describing: its footer and any lossy
      // lines make text counting unsafe. Trust only the validated native spans;
      // a present-but-malformed payload fails closed with no certification.
      if (details && Object.hasOwn(details, "broadRead")) {
        const broad = broadReadCoverage(details.broadRead, read.win);
        if (!broad) return;
        for (const span of broad.spans)
          certify(coverage, read.path, span, "read", snap);
        if (
          broad.completeFile ||
          (broad.eof &&
            broad.totalLines > 0 &&
            coversAll(coverage.get(read.path)?.spans ?? [], {
              start: 1,
              end: broad.totalLines,
            }))
        ) certify(coverage, read.path, { start: 1, end: Infinity }, "read", snap);

        if (
          ruleEnabled("reReadConsume") &&
          r1xPrior?.stat &&
          snap &&
          r1xPrior.stat.mtimeMs === snap.mtimeMs &&
          r1xPrior.stat.size === snap.size
        ) {
          const lines = broad.spans.reduce((n, s) => n + s.end - s.start + 1, 0);
          const overlap = broad.spans.reduce(
            (n, s) => n + overlapLines(r1xPrior.spans, s),
            0,
          );
          if (lines > 0 && overlap > 0 && overlap / lines >= R1X_OVERLAP) {
            const shown =
              read.path.length > 57 ? `…${read.path.slice(-56)}` : read.path;
            return resultNotice(event, `Token Economy (Re-read): ${Math.round((overlap / lines) * 100)}% of the ${lines} lines just read from '${shown}' were already in context — act on them or aim the next window at unread lines.`);
          }
        }
        return;
      }
      const counted = countTextLines(content);
      const lines =
        typeof trunc?.outputLines === "number"
          ? trunc.outputLines
          : counted.lines;
      const truncated = trunc ? trunc.truncated === true : counted.truncated;
      if (lines > 0) {
        // an untruncated, uncompacted whole-file request certifies everything —
        // nothing exists past EOF, so any later window is already in context
        const wholeFile =
          read.win.start === 1 &&
          read.win.end === Infinity &&
          !truncated &&
          !elided;
        if (wholeFile) {
          certify(coverage, read.path, { start: 1, end: Infinity }, "read", snap);
        } else {
          // §9 (2026-10-25): under head-tail compaction only the rendered
          // head/tail runs entered context — the omitted middle stays
          // uncertified, so it remains readable. Runs only when the result
          // reports compaction; every other read keeps the window math.
          const rendered = elided
            ? renderedCoverageFromBlocks(
                content,
                read.win.start,
                omissions,
                read.win.end,
              )
            : undefined;
          const spans = rendered?.spans;
          if (spans && spans.length > 0) {
            for (const s of spans) certify(coverage, read.path, s, "read", snap);
            recordGaps(coverage, read.path, rendered.gaps);
          } else {
            certify(
              coverage,
              read.path,
              { start: read.win.start, end: read.win.start + lines - 1 },
              "read",
              snap,
            );
            traceGate({
              ev: "certify-read",
              path: read.path,
              span: { start: read.win.start, end: read.win.start + lines - 1 },
              lines,
              truncated,
              elided,
              callId: event.toolCallId,
            });
          }
        }
      }
      // R1x warn tier (2026-10-26): >=50% of this read's RENDERED lines were
      // already certified (stat-fresh) — append a note to the result; warn
      // never blocks. R1 (full coverage) blocks at call time; this catches
      // the partial ledgering slips (batch duplicate windows, post-elision
      // re-fetch of rendered runs) the 2026-10-26 session audit quantified.
      if (
        ruleEnabled("reReadConsume") &&
        lines > 0 &&
        r1xPrior?.stat &&
        snap &&
        r1xPrior.stat.mtimeMs === snap.mtimeMs &&
        r1xPrior.stat.size === snap.size
      ) {
        const runs =
          (elided
            ? renderedSpansFromBlocks(
                content,
                read.win.start,
                omissions,
                read.win.end,
              )
            : undefined) ??
          [{ start: read.win.start, end: read.win.start + lines - 1 }];
        const num = runs.reduce(
          (a, s) => a + overlapLines(r1xPrior.spans, s),
          0,
        );
        const frac = lines > 0 ? num / lines : 0;
        if (num > 0 && frac >= R1X_OVERLAP) {
          const shown =
            read.path.length > 57 ? `…${read.path.slice(-56)}` : read.path;
          return resultNotice(event, `Token Economy (Re-read): ${Math.round(frac * 100)}% of the ${lines} lines just read from '${shown}' were already in context — act on them or aim the next window at unread lines.`);
        }
      }
      return;
    }
    const bashBlockedCmd = pendingBashFull.get(event.toolCallId);
    if (bashBlockedCmd !== undefined) {
      pendingBashFull.delete(event.toolCallId);
      // our synthesized block results carry isError + a family-prefixed
      // text; a real command failure ("bash: xyz: command not found") must
      // not arm the escalation — hence the prefix match, not isError alone
      const fam = blockFamilyOf(event);
      if (fam && fam !== "Permission Gate (Destructive)") {
        // 2026-10-11: the destructive family never arms Re-block — its
        // verbatim re-send must independently re-prompt, not be told the
        // old reason still stands
        const reblocked = fam.includes("(Re-block)");
        turn.lastBlockedBash = {
          cmd: bashBlockedCmd,
          family: reblocked && turn.lastBlockedBash ? turn.lastBlockedBash.family : fam,
          ts: Date.now(),
          mut: turn.mutationSeq,
        };
      }
    }
    const bashBase = pendingBash.get(event.toolCallId);
    if (bashBase !== undefined) {
      pendingBash.delete(event.toolCallId);
      turn.lastBashRun.set(bashBase, {
        ts: Date.now(),
        mut: turn.mutationSeq,
        failed: event.isError === true,
      });
      // H5/B20: a successful mutating bash command bumps mutationSeq like an
      // edit/write — failures and watchers never do (a failed pull changed
      // nothing). 2026-10-11: git -C . pull & co. normalize first; a successful
      // DESTRUCTIVE_BASH match counts too (item 7)
      if (
        !event.isError &&
        isMutatingCommand(String(event.input?.command ?? ""))
      )
        turn.mutationSeq++;
      const lg1ErrNote = lg1RecordResult(turn, event.isError === true);
      if (lg1ErrNote) return resultNotice(event, lg1ErrNote);
      const phNote = phaseRecord(
        turn,
        isVerifyCommand(String(event.input?.command ?? "")) ? "verify" : "other",
        event.isError === true,
      );
      // H1 owns oversized results: returning content here would replace the cap
      // (later handlers win the composition), so the note is skipped when the
      // output is already at H1's 40-line / 2 KB budget.
      const warnList = pendingWarns.get(event.toolCallId) ?? [];
      pendingWarns.delete(event.toolCallId);
      const warnNote = warnList.join(" ");
      const notes = [phNote, warnNote].filter(Boolean).join(" ");
      if (notes && (finalBudgetEnabled || !oversizedBashResult(event))) return resultNotice(event, notes);
      return;
    }
    const entry = pendingEdits.get(event.toolCallId);
    if (entry === undefined) return;
    pendingEdits.delete(event.toolCallId);
    if (!entry.path) return; // malformed pathless call — nothing to track
    let lg1Note: string | undefined;
    if (event.isError) {
      // failed edit/write: content may have drifted — a re-read is legitimate
      coverage.delete(entry.path);
      traceGate({ ev: "drop-edit-error", path: entry.path, callId: event.toolCallId });
      lg1Note = lg1RecordResult(turn, true);
    } else {
      // A12c (2026-11-18 audit): a CONFIRMED write's landing path is
      // re-realpathed — a symlink swap between the approval and the landing
      // put the bytes somewhere the user never approved. Fail closed:
      // surface an error and drop certification; an unresolvable target
      // (deleted again) falls through — the result's own error covers it.
      if (entry.realExpected !== undefined) {
        try {
          const landed = realpathSync(entry.path);
          if (landed !== entry.realExpected) {
            coverage.delete(entry.path);
            traceGate({ ev: "symlink-drift", path: entry.path, callId: event.toolCallId });
            return {
              content: [
                {
                  type: "text",
                  text: `Permission Gate (Symlink drift): the confirmed write landed at '${
                    landed.length > 40 ? `…${landed.slice(-39)}` : landed
                  }' — not the approved path (symlink swap mid-flight). Re-realpath and verify before trusting this write.`,
                },
              ],
              isError: true,
            };
          }
        } catch {
          /* target unresolvable — nothing to compare */
        }
      }
      // R10: a successful edit/write mutates the tree — verify re-runs become legitimate
      turn.mutationSeq++;
      // LG1: count the landed mutation; may arm the one-shot loop block
      lg1Note = lg1RecordMutation(turn, entry.path);
      phaseRecord(turn, "edit", false);
      // item 6 (2026-10-11): prior spans describe the exact pre-edit bytes.
      // Drop the path's coverage when any anchor was fuzzy (its line-shift
      // contribution is unknown) or the file drifted between certification
      // and this edit (external writer) — certifying against the fresh
      // post-edit stat used to re-validate those stale spans by accident.
      // Applies with AND without exact spans (a fuzzy-only call has none).
      const prior = coverage.get(entry.path);
      const drifted =
        entry.kind === "edit" &&
        prior !== undefined &&
        (entry.fuzzy === true ||
          entry.preStat === undefined ||
          (prior.stat !== undefined &&
            (prior.stat.mtimeMs !== entry.preStat.mtimeMs ||
              prior.stat.size !== entry.preStat.size)));
      if (drifted) coverage.delete(entry.path);
      // fuzzy-matched anchors carry no spans — nothing more to certify (errs allow);
      // snapshot AFTER our own edit so mtime reflects the post-edit content
      if (entry.spans) {
        const snap = await snapshot(entry.path);
        // B4/H9 (2026-10-08): lines below the first edited original line
        // shifted when line counts changed. Shift certified spans by the
        // edit's line delta (2026-10-18: replaces truncation — truncation
        // decertified valid spans and forced a re-read before every
        // follow-up edit), then certify the fresh post-edit spans.
        const cur = coverage.get(entry.path);
        if (cur && entry.firstEditedLine !== undefined) {
          coverage.set(entry.path, {
            ...cur,
            spans: shiftSpansForEdit(
              cur.spans,
              entry.firstEditedLine,
              entry.delta ?? 0,
              entry.regions,
            ),
            // pre-edit gap line numbers are stale after the shift; new
            // reads re-record fresh gaps (C3)
            gaps: undefined,
          });
        }
        // search-printed line numbers are pre-edit coordinates — shift them
        // by the edit's exact delta instead of dropping (2026-10-28: the
        // drop decertified lines the diff proves moved; the session watched
        // ~5 needless Unread blocks from it). Fuzzy/drifted edits deleted
        // coverage above and never reach here with spans.
        const hits = searchHits.get(entry.path);
        if (hits && hits.size > 0 && entry.firstEditedLine !== undefined) {
          const shiftedHits = shiftSpansForEdit(
            [...hits].map((n) => ({ start: n, end: n })),
            entry.firstEditedLine,
            entry.delta ?? 0,
            entry.regions,
          );
          searchHits.set(
            entry.path,
            new Set(shiftedHits.map((s) => s.start)),
          );
        }
        for (const s of entry.spans)
          certify(coverage, entry.path, s, entry.kind, snap);
      }
      // S5 M3 (2026-10-16): chain the post-op content hash — the next
      // edit/write on this path compares it to catch same-stat drift
      // (spec §5.3). Over-cap files store undefined → chain cleanly off.
      const cur = coverage.get(entry.path);
      if (cur) cur.hash = await hashFile(entry.path);
    }
    // edit-path warn notes (AG family at warn since 2026-10-28): flush
    // pendingWarns exactly like the bash branch — a warn whose reason never
    // reaches the model is a silent pass, not a teaching layer.
    const warnNote = (pendingWarns.get(event.toolCallId) ?? []).join(" ");
    pendingWarns.delete(event.toolCallId);
    const notes = [lg1Note, warnNote].filter(Boolean).join(" ");
    if (notes)
      return {
        content: [
          ...(event.content ?? []),
          { type: "text", text: notes },
        ],
      };
  });

  // A9 (2026-11-18 audit): an allowed bash redirect/tee write landed — record
  // the target's post-write stat+hash as the binding truth (a later shell
  // write with a drifted stat blocks Stale), and drop certified coverage: the
  // shell wrote unknown content over the file, so prior spans no longer
  // describe it (a re-read stays legitimate — only savings are lost).
  on("tool_result", async (event) => {
    if (!isBashKind(event)) return;
    const targets = pendingBashWrites.get(event.toolCallId);
    if (!targets) return;
    pendingBashWrites.delete(event.toolCallId);
    for (const t of targets) {
      const snap = await snapshot(t);
      if (!snap) {
        bashWriteBinds.delete(t); // gone on disk — nothing to bind
        continue;
      }
      bashWriteBinds.set(t, { stat: snap, hash: await hashFile(t) });
      coverage.delete(t);
    }
  });

  // cadence nudge (2026-10-11): NON-blocking — appended once to the next real
  // tool_result when turns or context tokens cross the AGENTS.md Token
  // Economy thresholds; never rides a synthesized block result
  on("tool_result", async (event, ctx) => {
    const budget = scopedBudget(event);
    const cadence = `Cadence: ~${CADENCE_TURNS} turns / high context this session — the prefix now dominates cost. Propose compaction or a fresh session.`;
    const usage = !turn.cadenceFired && ctx?.getContextUsage?.();
    const overCtx = !!usage && usage.tokens !== null && usage.tokens >= CADENCE_CTX_TOKENS;
    const offerCadence = !turn.cadenceFired && ruleEnabled("cadenceNudge") &&
      (turn.turnsSeen >= CADENCE_TURNS || overCtx) && !blockFamilyOf(event) &&
      (!isBashKind(event) || !oversizedBashResult(event));
    if (!offerCadence) return;
    if (!budget) {
      turn.cadenceFired = true;
      return resultNotice(event, cadence);
    }
    // queued after product notes so a tight budget drops cadence first
    queuedNotes.set(event, [...(queuedNotes.get(event) ?? []), cadence]);
  });

  on("session_compact", async () => {
    // the compaction summary replaced earlier read/edit content — nothing
    // is in context anymore, so every re-read and re-run is legitimate again
    coverage.clear();
    // 2026-10-11: cadence too — compaction just shrank the prefix, and the
    // summary starts a fresh turn budget
    turn.turnsSeen = 0;
    turn.cadenceFired = false;
    // LG1: compaction starts a fresh turn budget like cadence
    lg1Reset();
    pendingReads.clear();
    pendingEdits.clear();
    pendingBash.clear();
    turn.lastBashRun.clear();
    pendingBashFull.clear();
    turn.lastBlockedBash = undefined;
    // TE1: compaction starts a fresh turn budget like cadence
    teCallsThisTurn = 0;
    teSingleStreak = 0;
    teWarnedStreak = false;
  });

  // TE1 (agent-behaviour audit AB-5, 2026-11-18): linear one-call-per-turn
  // chains dominate the heaviest sessions (78.5% of window sessions were
  // size-1-batch dominated; the 10 heaviest scored parallel share 7-23%).
  // NON-blocking by contract (warn never block), so severity gates only
  // on/off and this handler cannot return a block whatever the config says.
  let teCallsThisTurn = 0;
  let teSingleStreak = 0;
  let teWarnedStreak = false;
  on("tool_result", async (event) => {
    if (!ruleEnabled("tokenEconomy")) return;
    if (teWarnedStreak) return;
    if (teCallsThisTurn !== 1) return; // only a lone call's result qualifies
    if (teSingleStreak + 1 < 5) return;
    if (blockFamilyOf(event)) return; // never ride a synthesized block result
    teWarnedStreak = true;
    return resultNotice(
      event,
      "Token Economy (Batching): 5 consecutive single-call turns — batch independent calls in one turn (parallel tool calls in one message) to cut round-trips and prefix re-billing.",
    );
  });

  // Final admission (PI_FINAL_TOOL_BUDGET=1): every notice producer above
  // queues through resultNotice, so this last handler is the only place a
  // notice can still change the model-visible result. Notes are tried in
  // order — cadence is queued last — and admitted only while the whole result
  // fits. Non-budget mode already returned them inline.
  on("tool_result", async (event) => {
    const notes = queuedNotes.get(event);
    const budget = scopedBudget(event);
    if (!notes || !budget) return;
    queuedNotes.delete(event);
    let patch: ToolResultEventResult | undefined;
    for (const note of notes) {
      const next = admitResultNotice({ ...event, ...patch }, note, budget);
      if (!next) continue;
      if (note.startsWith("Cadence:")) turn.cadenceFired = true;
      patch = next;
    }
    return patch;
  });

  // R1 resume hydration (2026-10-07): a resumed/continued session replays its
  // prior branch into context — replay that branch's read/write tool entries
  // through the same certify() path so dup-read coverage survives a process
  // restart (2026-10-05 audit: 258 dup reads / ~3,089K across 95 sessions;
  // post-resume reads were the untracked slice). Source of truth is
  // ctx.sessionManager.getBranch() — pi's own in-context projection — so a
  // fresh session (empty branch) is a natural no-op; `--continue` (reason
  // "startup"), in-process switches ("resume"/"fork") and reloads all work
  // without file-format guessing. Edits are skipped (span derivation needs
  // anchor validation — skipping only loses savings, never adds a false
  // block); R10 is skipped (10-min window makes it moot). Truncation is
  // derived from the replayed text; stale entries are dropped lazily by the
  // stat-mismatch check at the next read attempt.
  on("session_shutdown", () => { autopilot.reset(); });
  on("session_start", async (event, ctx) => {
    void event;
    lastBlock = undefined;
    autopilot.reset();
    // /yolo is session-scoped: a new (or in-process replaced) session never
    // inherits the previous session's bypass
    setYolo(false);
    // in-process switches reuse this module — drop the previous session's
    // coverage/pending state so only the new session's branch is certified
    coverage.clear();
    pendingReads.clear();
    pendingEdits.clear();
    pendingBash.clear();
    turn.lastBashRun.clear();
    pendingBashFull.clear();
    pendingSearchCalls.clear();
    searchHits.clear();
    tmpWriteTargets.clear();
    // TE1: new session, fresh batching streak
    teCallsThisTurn = 0;
    teSingleStreak = 0;
    teWarnedStreak = false;
    bashWriteBinds.clear();
    pendingBashWrites.clear();
    warnEscalation.clear();
    // A3 (2026-11-18): hash config.json + loader.ts; a drift vs the last
    // session warns in-context before the first tool call — a silent control-
    // plane edit must not arm unannounced. Best-effort: an unreadable state
    // file never blocks the session.
    try {
      const statePath = join(GATE_TREE, "../../.cache/permission-gate-state.json");
      const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
      const cur = sha(join(GATE_TREE, "config.json")) + sha(join(GATE_TREE, "loader.ts"));
      mkdirSync(dirname(statePath), { recursive: true });
      const prev = existsSync(statePath)
        ? (JSON.parse(readFileSync(statePath, "utf8")) as { gateFiles?: string })
        : undefined;
      if (prev?.gateFiles && prev.gateFiles !== cur)
        ctx?.ui?.notify?.(
          "permission-gate: config.json/loader.ts changed since the last session — review before trusting the gate",
          "warning",
        );
      writeFileSync(statePath, JSON.stringify({ gateFiles: cur, ts: Date.now() }));
    } catch {
      /* best-effort drift check */
    }
    turn.lastBlockedBash = undefined;
    turn.turnsSeen = 0;
    turn.cadenceFired = false;
    const raw = ctx.sessionManager.getBranch();
    if (raw.length === 0) return;
    // only the post-compaction slice is in context (same rule as the
    // session_compact handler and the handoff extension's branch walk)
    let compactIdx = -1;
    let firstKeptId: string | undefined;
    for (let i = raw.length - 1; i >= 0; i--) {
      const e = raw[i] as { type?: string; firstKeptEntryId?: string };
      if (e.type === "compaction") {
        compactIdx = i;
        firstKeptId = e.firstKeptEntryId;
        break;
      }
    }
    const keptIdx = firstKeptId
      ? raw.findIndex((e) => (e as { id?: string }).id === firstKeptId)
      : -1;
    const branch =
      compactIdx < 0
        ? raw
        : [
            ...(keptIdx >= 0 ? raw.slice(keptIdx, compactIdx) : []),
            ...raw.slice(compactIdx + 1),
          ];
    const pending = new Map<
      string,
      {
        path: string;
        win: LineSpan;
        write?: boolean;
        edited?: boolean;
        fused?: boolean;
        ts?: number;
      }
    >();
    for (const entry of branch) {
      if ((entry as { type?: string }).type !== "message") continue;
      // H6 (2026-10-08): entry ISO timestamp — hydration certifies only while
      // the file still predates the replayed read (mtime <= ts, 1s slack);
      // a file changed after that read certifies nothing (stale content)
      const entryTs =
        Date.parse(
          String((entry as { timestamp?: unknown }).timestamp ?? ""),
        ) || 0;
      const msg = (
        entry as { message?: { role?: string; content?: unknown[] } }
      ).message;
      if (!msg || !Array.isArray(msg.content)) continue;
      if (msg.role === "assistant") {
        for (const b of msg.content) {
          const call = b as {
            type?: string;
            id?: string;
            name?: string;
            arguments?: Record<string, unknown>;
          };
          if (call?.type !== "toolCall" || !call.id) continue;
          if (
            (call.name === "piread" ||
              call.name === "read" ||
              call.name === "write" ||
              call.name === "piwrite" ||
              call.name === "edit" ||
              call.name === "piedit") &&
            typeof call.arguments?.path === "string"
          ) {
            const path = normPath(call.arguments.path);
            if (!path) continue;
            if (call.name === "write" || call.name === "piwrite") {
              pending.set(call.id, {
                path,
                win: { start: 1, end: Infinity },
                write: true,
                ts: entryTs,
              });
              continue;
            }
            // H6/B7 (2026-10-08): a replayed edit's anchors can't be re-validated
            // here — clear coverage for the path instead of certifying stale
            // spans (errs allow; the pre-edit content is not what's on disk)
            if (call.name === "edit" || call.name === "piedit") {
              pending.set(call.id, {
                path,
                win: { start: 1, end: Infinity },
                edited: true,
                ts: entryTs,
              });
              continue;
            }
            const start = Math.max(
              1,
              typeof call.arguments.offset === "number"
                ? call.arguments.offset
                : 1,
            );
            pending.set(call.id, {
              path,
              win: {
                start,
                end:
                  typeof call.arguments.limit === "number"
                    ? start + call.arguments.limit - 1
                    : Infinity,
              },
              fused: typeof readHits(call.arguments) === "string",
              ts: entryTs,
            });
          }
        }
      } else if (msg.role === "toolResult") {
        const res = msg as unknown as {
          isError?: boolean;
          content?: unknown[];
          details?: { locate?: unknown; broadRead?: unknown; finalRead?: unknown; compaction?: { strategy?: unknown; omittedChars?: unknown; omissions?: CompactionOmission[] | null } | null };
        };
        const id = (msg as unknown as { toolCallId?: string }).toolCallId;
        if (!id) continue;
        const p = pending.get(id);
        if (!p) continue;
        pending.delete(id);
        if (res.isError || !(res.content ?? []).length) continue;
        if (p.edited) {
          coverage.delete(p.path); // B7: the replayed edit invalidated prior spans
          continue;
        }
        if (
          p.write ||
          (res.content ?? []).some(
            (b) => (b as { type?: string })?.type === "image",
          )
        ) {
          const snap = await snapshot(p.path);
          // H6: certify only when the file predates this replayed write/read
          if (!(snap && p.ts && snap.mtimeMs > p.ts + 1000))
            coverage.set(p.path, {
              spans: [{ start: 1, end: Infinity }],
              kind: p.write ? "write" : "read",
              stat: snap,
            });
          continue;
        }
        const snap = await snapshot(p.path);
        // 2026-10-11: reads get the freshness rule writes already had —
        // a file changed after the replayed read certifies nothing
        if (snap && p.ts && snap.mtimeMs > p.ts + 1000) continue;
        if (res.details && Object.hasOwn(res.details, "finalRead")) {
          for (const span of finalReadCoverage(res.details.finalRead, p.win))
            certify(coverage, p.path, span, "read", snap);
          continue;
        }
        // fused replay: certify only the structured windows the replayed
        // result reports — whole-file math on a fused call invents
        // coverage; a replay without a parseable locate certifies nothing
        if (p.fused || (res.details && Object.hasOwn(res.details, "locate"))) {
          const located = locateReadCoverage(
            (res as { details?: { locate?: unknown } }).details?.locate,
          );
          if (located) {
            for (const s of located.spans)
              certify(coverage, p.path, s, "read", snap);
            if (located.spans.length > 0)
              recordGaps(coverage, p.path, located.gaps);
          }
          continue;
        }
        if (res.details && Object.hasOwn(res.details, "broadRead")) {
          const broad = broadReadCoverage(res.details.broadRead, p.win);
          if (!broad) continue;
          for (const span of broad.spans)
            certify(coverage, p.path, span, "read", snap);
          if (
            broad.completeFile ||
            (broad.eof &&
              broad.totalLines > 0 &&
              coversAll(coverage.get(p.path)?.spans ?? [], {
                start: 1,
                end: broad.totalLines,
              }))
          ) certify(coverage, p.path, { start: 1, end: Infinity }, "read", snap);
          continue;
        }
        const counted = countTextLines(res.content ?? []);
        if (counted.lines <= 0) continue;
        // Same interpretation as the live path: under head-tail compaction only
        // the rendered head/tail runs entered context. Legacy hydration
        // certified the whole window (or the whole file) and let an edit on an
        // omitted line pass Anchor Guard after resume (found in the Phase 2
        // replay, 2026-12-04).
        const compaction = res.details?.compaction;
        const elided =
          !!compaction &&
          compaction.strategy !== "none" &&
          typeof compaction.omittedChars === "number" &&
          compaction.omittedChars > 0;
        const wholeFile =
          p.win.start === 1 && p.win.end === Infinity && !counted.truncated && !elided;
        if (!wholeFile && elided) {
          const rendered = renderedCoverageFromBlocks(
            res.content ?? [],
            p.win.start,
            compaction.omissions,
            p.win.end,
          );
          if (rendered && rendered.spans.length > 0) {
            for (const s of rendered.spans)
              certify(coverage, p.path, s, "read", snap);
            recordGaps(coverage, p.path, rendered.gaps);
            continue;
          }
        }
        certify(
          coverage,
          p.path,
          wholeFile
            ? { start: 1, end: Infinity }
            : { start: p.win.start, end: p.win.start + counted.lines - 1 },
          "read",
          snap,
        );
      }
    }
  });
}
