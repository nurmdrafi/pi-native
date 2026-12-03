# Harness token and latency optimization: implementation plan

Spec: [Harness token and latency optimization](../specs/2026-12-02-harness-token-latency-design.md). Execute one stage at a time. The plan does not authorize commits, changes to Pi or its native tools, or model and provider changes.

## 0. Establish the offline baseline

The zero-provider-call decision supersedes the spec's controlled model-run requirement. Its stage metrics and quality and latency safeguards still apply; an offline pass alone does not satisfy them.

- [ ] Check the worktree and read the current rule anchors before editing. Preserve existing user changes, particularly in `AGENTS.md`.
- [x] Record historical event latencies and prepare local fixtures. Use [`scripts/harness-latency-offline.py`](../../scripts/harness-latency-offline.py), which executes no model sessions and sends no provider requests:

  ```sh
  python3 scripts/harness-latency-offline.py fixtures --repeat 3
  python3 scripts/harness-latency-offline.py history --end '2026-12-02T17:00:43+06:00'
  ```

- [ ] Capture both commands' JSON privately before the first rule edit and repeat after each stage. Fixtures compare full vs targeted reads, unbounded vs bounded shell output, changed retry behavior in a reference case, and whether a handoff reference is usable. They check evidence, diagnostic retention and the original shell status. Local operation timings are descriptive, not end-to-end task timings. Check denials and the context boundary on paper; do not trigger a real denial or fill a model context to test a threshold.
- [ ] Use the saved private audit as the reference and rerun [`scripts/pi-usage-audit/report.py`](../../scripts/pi-usage-audit/report.py) to measure token, retry, and output KPIs over explicit seven-day windows. The offline script supplements it with historical `durationMs` values and coverage, extrema for context, and recorded cumulative failed-tool duration. Use end timestamps with offsets; do not substitute session span or cumulative tool time for latency. Store raw output outside the tracked tree.
- [ ] Do not launch extra model sessions for this rollout. Use fresh sessions from normal work for observational validation where available. Compare like tasks and settings when possible; mark end-to-end latency, quality, and model adherence unverified without credible comparable samples. Controlled model sessions remain a separate opt-in if needed, not a prerequisite to running a local check.

## 1. Bound tool output

**Edit only:** `rules/file-lookup.md`, `rules/bash.md`. Keep existing searcher and file-view rules; replace or extend the matching bullets rather than adding duplicate guidance.

- [ ] Capture the initial output size, call count, status, and answer for the symbol and noisy-command fixtures. Before editing, demonstrate the unbounded case and show why the chosen bounded command still makes a failure diagnosable.
- [ ] Make hit mode or a narrow line view the default for large files; full reads require a task need. For shell commands, prefer native scopes and summaries. If capturing a noisy command, preserve its status, surface its key diagnostic, and use the saved output for a targeted follow-up rather than rerunning it. No blanket pipe-to-`head` instruction.
- [ ] Rerun the offline fixtures; require the same nonzero status, accessible diagnostics, and smaller visible payload. Use comparable normal sessions, if available, to check tool calls, completed answers, and task latency; do not infer them from local fixture timings.
- [ ] After a complete seven-day window, compare large unranged reads and verbose shell candidates per 1,000 assistant turns, separately and combined. Historical counts: 116 and 169 over 7,037 turns, respectively. Keep the stage only if the combined rate falls without hiding failures, adding rework, or worsening task latency. Roll back just the two scoped rule changes if the stage fails.

## 2. Stop retry loops

**Edit only:** `rules/call-economy.md`, in its recovery section. Do not weaken independent shell, edit, or gate restrictions.

- [ ] Capture baseline recovery behavior for ordinary failure and repeated failure. Inspect the existing denial wording for the dry-run check.
- [ ] Establish one counter per tool objective: use the first error to change arguments or approach; after the changed attempt fails, stop on that objective and report what blocked it. A denial is final for the blocked action: follow the stated remedy or ask, never resend or bypass. Preserve stricter existing limits.
- [ ] Verify corrective work in the offline reference case and review the second-failure and denial rules on paper. Check adoption in normal sessions for a clear blocker after the second failure. Report exact retries and the count and duration coverage of initial errors.
- [ ] After the next complete seven-day window, require declines in exact retries and repeated-retry sequences per 1,000 turns versus the preceding window. Historical counts: 49 and eight over 7,037 turns. Report initial errors and recorded time spent on failed tool calls separately. Roll back only this stage if it fails; retain an accepted output-bounding stage.

## 3. Bound context at task boundaries

**Edit only:** the existing checkpoint sentence in `AGENTS.md`, or the already-routed session-hygiene rule if that sentence has moved by the time the stage begins. Use one home. Recheck the working diff; do not rewrite surrounding user edits. Keep the cue brief enough to avoid increasing the always-on instruction budget.

- [ ] Verify what live context signal is available before choosing threshold wording. If there is no trustworthy absolute count, do not add a conversion or new instrumentation. Use natural boundaries for independent tasks and measure 100k offline; keep the existing near-150k and compaction-notice guidance.
- [ ] At a boundary at or above an observable 100k, propose compaction for continuing work or a fresh session for an independent next task. Use the [handoff fields in the design](../specs/2026-12-02-harness-token-latency-design.md#stage-3-bound-context-at-task-boundaries). No automatic restart or mid-task interruption.
- [ ] Check handoff references locally and review the boundary decision with cases at 99,999 and 100,000 tokens. Use normal sessions to measure whether handoffs avoid rediscovery, and note tokens, elapsed time, and rework where available. Use real logs for context observations.
- [ ] After the next complete seven-day window, require a lower share of assistant turns at 100k or above and no measured session above 200k. Historical baseline: 1,129 of 7,037 turns at or above 100k. If a session exceeds 200k, record why and leave the stage open rather than pretending it passed. Roll back only the new checkpoint wording if the stage fails.

## Decision gates and schedule

- Before each stage: show the measured baseline and expected file diff; make no unrelated edits. After edits: report focused fixture checks before asking whether the revision is final. Do not run lint, typecheck, or build checks before explicit final confirmation. For changes to always-on text, inspect its measured context budget during review and run the repo-prescribed final gate after confirmation.
- After each observation window: compare to the prior accepted configuration and record each KPI as pass, fail, or unverified. Hold active rules constant during the window. A local fixture pass is not a live acceptance pass. If normal usage leaves a required metric unverified, keep the stage provisional without claiming a gain; withdraw on a verified regression. Continue after the stage decision, not on the assumption that an unverified outcome passed. Savings estimates are not additive.
- Run local preparation and fixture verification without provider calls. Three sequential observation windows still need at least 21 calendar days of normal usage. Report what remains unverified rather than generating synthetic model traffic.
