# Native tools token-reduction plan

Reduce model input without making reads, exact edits, or debugging less reliable. Implement and measure one phase at a time. Phase 1 is approved for implementation as a default-off experiment; promoting it to the default depends on the replay below. Later phases are separate changes with separate rollback switches. Do not invoke `pidoc` for this work: even `pidoc --help` previously ran diagnostics and refreshed an index cache.

## Baseline and scope

- The audit estimated startup context at 3,313 tokens from 8,377 rendered system-prompt characters and 4,873 tool-schema characters. `AGENTS.md` accounted for 5,248 characters. `pidx` had the largest schema and was used six times in the sample.
- Across eight sessions, 892 tool results returned 1,390,547 UTF-8 text bytes; `piread` accounted for 70.3%. Mean uncached input was 167,423 tokens per session versus 7.15M total input tokens, with a 97.66% token-weighted cache hit rate. Cache hits reduce billing, not context size.
- Native `piread` compacts to 100 lines / 8,192 B today; the separate gate fallback is 300 lines / 8,192 B. `pibash` targets 40 lines / 2,048 B, but 12 sampled results exceeded at least one limit. Late notices and multiple text blocks can overrun a native body target. Images are attachments, not text.
- The README's −94.3% result is historical. The checked-in 23-case fixture shows 272,872 → 28,453 B (−89.57%) for a different workload. Neither number is a fresh result for this plan. Adding daemons is out of scope.

## Phase 1 — Trial a smaller broad-read profile

**Scope and dependencies.** Only native `piread` text calls without `hits` or an explicit `limit` use the trial, including offset-only continuations. The same call remains on its current path when the flag is off. Keep focused `hits`, explicit larger windows, images, built-in `read`, and `pibash` unchanged. Do not change startup guidance or compaction in this comparison. Land and verify coverage handling together with the wire change before opting in.

**Components.**

- In `extensions/piread/index.ts`, normalize arguments before selecting the profile. Carry the selection through daemon and one-shot dispatch. In `rust-tools/piread/src/{cli,main,serve,envelope}.rs`, add the opt-in request and response metadata without changing default result envelopes. Define the bounds in `scripts/gen-bounds.mjs` and regenerate the derived files rather than editing them by hand.
- In `rust-tools/piread/src/pipeline.rs`, retain a contiguous prefix of complete lines. The native result, including its footer, must fit both 40 lines and 2,048 UTF-8 bytes. Return the absolute offset of the first unread line. If the first line itself cannot fit, point to that same line with an explicit targeted-window remedy, not another offset-only call that would stall. Keep `compress.rs` and `locate.rs` behavior unchanged for other profiles.
- Carry absolute spans of complete, faithful source lines and EOF/continuation state in the envelope. In `extensions/permission-gate/index.ts`, use the same validated interpretation in live read bookkeeping and resume hydration; share it via `rules/read-coverage.ts`. The live path can use pre-compaction `truncation.outputLines`, and the current non-fused resume path infers spans from text. Neither is authoritative for trial results. Do not certify omitted or partial lines, lossy lines, or footer text; certify the whole file only when all source lines through EOF were visible. Preserve freshness checks and exact edit validation. Continuations and Anchor Guard's targeted corrective reads must pass when they address genuinely unread regions; don't relax duplicate-read or locate-first policy generally.

**Tests and acceptance.** Add Rust and `tests/parity/piread-*` coverage for both transports, defaults, exact limits, multibyte text, long lines, EOF, and repeated continuations. Add coverage and gate regressions in `tests/unit/read-coverage.test.mjs` and `tests/gate/anchor-validation.test.mjs`: a fully visible anchor works; an omitted or partial anchor must be read; the prescribed read unblocks the edit; resume neither invents visibility nor revives stale coverage. Check parity for focused reads, images, and explicit windows. Count later gate notice overruns separately from this phase's native budget. Apply the paired replay and promotion criteria below.

**Rollback.** Turn the profile off. Keep safe interpretation of trial metadata in sessions already recorded with it.

**Outcome (2026-12-02).** [Independent matched replay completed](native-tools-performance.md#phase-1-broad-read-trial-2026-12-02): all tasks passed, but the promotion criteria were not met. Keep the switch off by default. This satisfies the measurement dependency for Phase 2, not its implementation approval.

## Phase 2 — Enforce one final text budget per result

**Dependency.** Measure Phase 1 independently before changing final cap enforcement. Reuse the visible-span contract so the cap and read ledger agree.

**Components.** In `extensions/permission-gate/{index.ts,config.json,rules/bash-cap.ts}`, put notice admission and the final budget check after all model-visible result shaping. Count UTF-8 bytes and lines over the result as a whole, including text blocks, separators, and notices. Profiles may have different ceilings, but never grant a separate allowance to each block. Verify how Pi projects `structuredContent`; prevent model-visible duplication or bypass without changing non-model consumers unnecessarily. Keep image attachments unchanged and cap any accompanying text.

Rust still decides which lines survive: `rust-tools/piread/src/{pipeline,compress,locate}.rs` for read spans and `rust-tools/pibash/src/{accumulator,compress}.rs` for diagnostic windows. Pass the required metadata through `extensions/{piread,pibash}/index.ts`. Native compression should prevent a second selection pass, not bypass the final check. Reserve space for continuation, spill, and denial remedies; drop optional cadence and economy notices first. If a fallback trims a read, reconcile visibility before certifying coverage. Keep private spill behavior and a usable fallback when writing a spill fails.

**Tests and acceptance.** Test actual hook order and model projection, including native and fallback results, nonzero exits, multiple text blocks, image plus text, oversized UTF-8 lines, late notices, and spill failure. Require zero final text overruns in scoped cases, retained fixture diagnostics, usable remedies, and no false coverage or edit regressions.

**Rollback.** Restore the prior result handlers without changing the Phase 1 profile switch.

**Status (implementation).** Behind `PI_FINAL_TOOL_BUDGET=1`; measured on 2026-12-04, so the default stays off (see Outcome). The gate now bounds the whole result before bookkeeping, queues late notices for a final admission pass, drops optional cadence and economy notices first, and publishes `details.finalRead` (live and resume) that certifies only faithful, complete source lines. Native `piread` reserves the continuation and marker inside that budget, and `pibash` reserves its exit footer before selecting diagnostic windows. `tests/gate/final-tool-budget.test.mjs` drives the real hook chain and provider projection (native/fallback, failures, notices, images, oversized lines, spill failure, live and resumed coverage).

**Outcome (2026-12-04).** [Independent matched replay completed](native-tools-performance.md#phase-2-whole-result-budget-trial-2026-12-04): the trial arm had zero overruns on every fixture and task (control: three) with no attributable wrong edit, false certification or stranded continuation, and p90 added reads was +1, but the median paired total input rose 8.3% (p90 +63.8%). The promotion rule is not met; keep the switch off by default and report the gap. Two defects found on the way are fixed regardless of the switch: legacy resume hydration now honors `compaction.omissions` (it had certified compacted reads as complete after resume), and a capped `hits` result points back at the pattern instead of a sequential offset. A six-pair rerun of discovery and resume-edit with reworded prompts (24 tasks, all passed) confirms the gap per task: resume-edit +26.1% median paired total input with a third more read calls, discovery flat at −0.8%. The verdict stands.

## Phase 3 — Slim the startup prefix and make `pidx` opt-in

**Dependency.** Measure the rendered prompt and active schemas before editing. Verify Pi's tool activation API and provider-visible schema behavior.

**Components.** Make surgical edits to `AGENTS.md` and `rules/call-economy.md`: keep always-on safeguards in startup context, move decision-specific detail behind existing references, and remove duplicate guidance. In `extensions/pidx/index.ts`, make the schema inactive by default and provide explicit session opt-in and opt-out, for example via a command. Use `settings.json` only if a persistent preference is needed. Do not change index execution or access checks; enabling the schema must not scan logs or refresh caches.

**Tests and acceptance.** Check rendered prompts and provider-visible schemas at startup, during activation and deactivation, and after resume. Require measurable startup savings, no default `pidx` schema, and a working audit path once enabled. Exercise policy scenarios to verify that moving text did not weaken safeguards.

**Rollback.** Restore default tool activation and revert prompt edits independently.

## Phase 4 — Compact at task boundaries

**Dependency.** Verify Pi's retained-suffix semantics and the gate's live and resumed coverage handling. Start with a manual `/compact` pilot; add a `session_before_compact` hook only if the pilot justifies it.

**Components.** Document the workflow in `rules/call-economy.md`; leave automatic compaction disabled in `settings.json` during the pilot. Offer compaction after a completed phase when enough work remains to repay the summary request, not during an unresolved tool sequence or before a final reply. Preserve decisions and constraints, file paths and relevant regions, tests run and their outcomes, and unresolved work with its next action. Keep references to evidence, not old tool transcripts. In `extensions/permission-gate/index.ts`, check live `session_compact` clearing and resume hydration against the actual retained suffix. A summary is never evidence that an exact anchor was read.

**Tests and acceptance.** Resume matched tasks after compaction, including an edit that must re-read its anchor. Require every handoff fact, no false coverage, no task failures attributable to compaction, and lower net input including the summarization request.

**Rollback.** Disable the workflow or hook; leave session history intact.

## Matched-task replay

1. Keep `tests/tools/bench/model-visible-baseline.mjs` and `tests/fixtures/bench/model-visible-baseline.json` as deterministic output and retention checks. For phase comparisons, use the same cases and model-visible projection for both arms; don't compare unmatched historical percentages.
2. Run separate adaptive paired tasks from identical snapshots with the same task prompts, model, settings, permissions, and cache policy. Toggle one phase at a time. Counterbalance order, repeat noisy pairs, and report cache state and run failures. Use selected `sessions/` logs to design cases, not as a substitute for replay.
3. Include broad discovery, continuation-heavy files, dense and sparse `hits`, explicit larger debugging windows, multi-anchor edits, and resume. For Phase 4 include a distinct next task after the boundary. Let the model choose follow-up calls: a fixed transcript cannot measure extra paging or changed edit behavior.
4. Record final model-visible UTF-8 result bytes by tool and task; follow-up reads, retries, and gate blocks by cause; uncached `input` and total `input + cacheRead + cacheWrite` from `scripts/session-cost.mjs`; peak context; exact diff and anchor correctness; and task success against fixed checks. Report paired deltas, median and tail behavior. Where possible, distinguish intentional continuation from recovery reads.
5. Publish matched results in `docs/native-tools.md` and `docs/native-tools-performance.md` and update `scripts/bench-charts.mjs` where relevant. Keep historical figures explicitly tied to their original workloads.

### Smaller-cap promotion or revert criteria

Keep the smaller cap only if broad-read result bytes fall at least 25%, median total input falls at least 10% on broad-read tasks, median uncached input does not rise, and the p90 of paired added follow-up reads is at most one. Require no attributable task failures, wrong edits, false read certifications, or stranded continuations. Revert on a correctness regression or if added paging erases input savings. If measured changes are noisy or coverage is incomplete, leave the trial off by default and report what remains unverified.
