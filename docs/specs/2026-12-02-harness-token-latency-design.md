# Harness token and latency optimization

Status: design approved; written spec awaiting review. No runtime changes are authorized by this document.

## Goal and scope

Reduce avoidable context, tool calls, and task latency without losing diagnostic detail, lowering answer quality, or weakening safety checks. Change existing harness instructions in stages; measure using private session logs and a small repeatable task set. Model routing, pricing, provider changes, cache-write investigation, Pi core, native tools, and gate behavior are out of scope. No new always-on tool, extension, or skill.

## Baseline

Use the private audit for 2026-11-25 17:00:43 to 2026-12-02 17:00:43 UTC+06:00. It recorded 417,849,353 tokens including compaction and 97.26% assistant cache efficiency. The 7,037 assistant turns included 1,129 at or above 100k context. The audit found 116 large unranged reads, 169 verbose shell candidates without an obvious command-side bound, 646 marked tool errors, 49 exact-argument retries, and eight repeated-retry sequences. Logged cost is not an acceptance metric. No historical task-latency baseline was established; collect it before changing instructions.

## Design and rollout

Each stage changes one behavior. Apply it to fresh sessions so an existing session does not mix old and new instructions. Keep one copy of each rule at the existing decision point. Update a reference or routing cue only if it would otherwise contradict the rule or fail to surface it. Do not expand the always-on instruction budget for examples or measurement guidance.

### Stage 1: Bound tool output

Put read defaults in the file-lookup guidance and shell defaults in the shell guidance. Prefer a literal hit or a line window; request a whole file only when the task needs it. For search, diff, build, and test output, prefer native count, summary, quiet, or scope options. Use a shell-side bound only if the original failure status is preserved and failure details remain retrievable. Start with a summary and fetch the specific detail needed for the next decision; do not rerun an expensive command just to recover its output when the original output is available.

**Acceptance:** the combined count of qualifying unranged reads and verbose shell results per 1,000 assistant turns falls from the prior window, with both categories reported separately. On repeatable tasks, check visible result size and tool calls per completed task; reject a change that hides a failure, required evidence, or causes extra corrective work.

### Stage 2: Stop retry loops

Revise the existing recovery guidance in `rules/call-economy.md`; do not add a competing counter. On the first ordinary failure for a tool objective, use the error to change the arguments or approach. If the changed attempt also fails, stop work on that objective and report the blocker and evidence. A gate denial is final for the blocked action: follow its stated remedy or ask; do not retry it or take an alternate route around it. Keep stricter existing edit and verification limits.

**Acceptance:** exact retries after tool errors and repeated-retry sequences per 1,000 assistant turns decline from the prior window. Report absolute counts and time spent on failed tool calls separately, so reduced retries cannot hide a rise in initial errors. Confirm that an ordinary recoverable failure can still be corrected and that denials are not retried.

### Stage 3: Bound context at task boundaries

Extend the existing session-hygiene guidance, without duplicating it. At a natural task boundary at or above 100,000 observable context tokens, finish the current checkpoint and propose supported compaction or a fresh session. Prefer a fresh session for an independent next task; use compaction for continuing work where the relevant thread would otherwise be costly to reconstruct. A handoff includes the goal, current state, key file references, verification status, and next action. Do not infer an exact context size from prose or trigger a restart mid-task. If the live interface cannot expose a trustworthy absolute count, use task boundaries for independent work and evaluate the threshold offline; preserve the existing guidance near 150k or on a compaction notice. No automatic compaction or restart is introduced.

**Acceptance:** the share of assistant turns at or above 100k falls from the prior window, and no measured session exceeds 200k. Record peak context and any exceptions explicitly; exceeding 200k leaves the stage open rather than interrupting critical work. Count summary and compaction usage, elapsed handoff time, and any rework needed to restore state.

## Measurement and verification

1. Before the first change, run the same small set of read/search, noisy-command, and recoverable-error tasks with the existing instructions. Use safe local fixtures, fixed inputs, the same model and thinking level, and new sessions. Include a continuing task that can exercise handoff behavior without manufacturing real production work. Define expected outcomes before running it. Compare like cache conditions and label warm and cold runs separately if both are collected.
2. Measure end-to-end wall time from task submission to completed result, including any handoff or corrective work. For assistant and tool latency, use recorded `durationMs` when present; report coverage and sample count, median and p95. Treat p95 from a small sample as descriptive rather than as an acceptance gate. Do not substitute session span, inter-entry gaps, or added overlapping tool durations for task wall time. Use an external timer for repeatable tasks if logs cannot mark task boundaries reliably.
3. After each stage, repeat the task set and collect one complete, nonoverlapping seven-day window. Use entry timestamps and the same definitions as the baseline. Report raw counts, rates per 1,000 assistant turns where specified, and sample coverage. Compare the stage to the previous accepted configuration; show the original audit for reference. Keep reports and output with private paths outside the tracked tree. If a metric has no usable samples, mark it unverified and record why.
4. Verify expected results, diagnostic detail, exit-status preservation, and recovery behavior. Keep a stage only if its primary metric improves and repeatable task latency and quality do not regress. If the comparison is inconclusive or noisy, repeat the affected task or extend observation before accepting. Observational week-to-week changes do not prove causation; compare against the repeatable tasks. Keep stage outcomes separate; do not sum hypothetical savings.

## Interfaces and deliverables

- Existing scoped instructions supply the behavior; no public interfaces change. Existing permission, portability, and verification restrictions remain in force.
- The existing audit provides the token, context, retry, and result-size baseline. An offline measurement procedure may read duration fields from logs and record repeatable task timings; it must not change the session log format or instrument the live harness.
- The implementation plan will identify exact edit paths and fixtures, preserve unrelated working-tree changes, and define rollback per stage. No implementation starts until this written spec is reviewed.
