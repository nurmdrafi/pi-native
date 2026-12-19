# Freehand Pi performance targets

Keep one full-featured coding harness. Improve one metric at a time without
losing correctness, safeguards, or on-demand features. A faster failed task
does not count. Apply changes on `freehand`; do not use public cross-machine
figures as pass thresholds.

## Start with context and successful completion

On a fixed set of representative repository tasks, including noisy shell
output and ambiguous repair cases, require no new failures or scope
violations. Target **at least 10% less total input per verified success**
than a pinned Freehand baseline. Count all attempts, keep tool calls and
diagnostics visible to the grader, and report uncached input and API-equivalent
cost separately. No selection layer or broad default prompt changes.
Any live model run requires approval of the exact model and test budget.

Then target **at least 5% lower median and p95 wall time** on matched successful
runs. Pin the Mac, Pi build, fixture, model, effort, and cache policy, and
repeat before accepting changes. Record startup separately from tool time
and provider time. Do not remove workload or test coverage to improve speed.

## Keep CPU and memory separate

This follow-up replay ran 3 × 100 shell calls offline. All 300 result markers
and exit statuses passed. At the sampled tree RSS peak, the median split was
**218.2 MiB in the Node/Pi process and 6.5 MiB in descendants**; the median
tree peak was 224.6 MiB. Median sampled CPU lower bound: **0.887 core-s**,
including **0.681 core-s** in the root. Median wall time was 5.504 s and
startup was 0.379 s. There was no runtime change between this and the previous
measurement; the wall-time difference is not an improvement claim.
The [numeric receipt](runs/freehand-resource-attribution-macos-2026-12-19.json)
contains the optional reaped-child probe; it added no CPU in these trials
and is not needed for routine tracking.

The measured peak contribution of all descendants was only about 3%.
A Superbash rewrite is therefore unlikely to close a large peak-RSS gap
for this workload. Profile the main process before considering memory
changes. Treat a repeatable **greater-than-5% regression** against the
matched local baseline in sampled CPU or peak RSS as a reason to investigate.
Keep the [500-call sustained check](runs/freehand-process-tree-sustained-macos-2026-12-19.md)
for growth or hangs. Do not optimize against the combined public score until
the comparators use the same protocol, workload, launch path, and machine.
