# RTK adoption review: benchmark meaning and Freehand coverage

## Published results

RTK applies command-aware output filters before the agent sees the results.
Its integrations can rewrite a command to call RTK; the embedding interface
separates deciding the rewrite from invoking it. RTK groups status entries,
reduces test progress, preserves diagnostics, and provides raw recall/bypass.
[Command coverage](https://www.rtk-ai.app/docs/resources/what-rtk-covers/) ·
[Embedding contract](https://www.rtk-ai.app/docs/getting-started/embedding/).

The [historical v0.37.0 example](https://github.com/rtk-ai/rtk/blob/v0.37.0/README.md#token-savings-30-min-claude-code-session)
reports about 118,000 → 23,900 estimated tokens across listed command outputs
(about 80% fewer). In that example, grep/rg are 16,000 → 3,200, Git status
3,000 → 600, and Cargo/npm test 25,000 → 2,500. These are RTK's example
figures against unfiltered command output. They are not a claim about bill
reduction, an independent model task-completion comparison, or a result
against Freehand's already-bounded previews.

[RTK's current savings documentation](https://www.rtk-ai.app/docs/resources/savings-explained/)
defines the estimate as output bytes divided by four. Its
[published benchmark page](https://www.rtk-ai.app/benchmarks/) returned
no downloadable result table in this review, so do not treat the example
as a verified cross-harness score.

## Freehand candidate and coverage

The [native prototype](superbash-grouped-search-offline-2026-12-19.md)
showed about 40–44% fewer preview bytes on three dense fixtures versus
installed Superbash, while displaying all matches and retaining the full
raw result. Eight controls passed through. This proves technical
feasibility only for the supported shape.

I inspected command arguments without executing them in one saved
24-run Freehand benchmark cohort. Of **77 shell calls**, **24 mentioned
ripgrep across 19 runs**, but **none** passed the candidate's strict
command eligibility check. Counts describe this synthetic benchmark
cohort, not everyday sessions. The test candidate requires one plain
literal numbered search with explicit files and a stable output shape.
Merely containing `rg` does not make a compound call safe to treat as
a standalone match list.

## Decision

Keep the candidate offline; do not enable it by default or install RTK
inside Freehand. A lossless formatter is feasible but the current grammar
would have helped none of the recorded calls. Broaden support only after
finding a frequent, unambiguous command shape in fresh evidence. Use
shadow result measurements and an independently graded paired test before
promotion. Reuse Superbash's single execution, result cap, truthful exit
status, and recovery receipt; do not add an agent-facing selector, global
rewrite hook, or proxy. The shipped npm-warning fix already follows
the high-value diagnostic-first principle and has its own live A/B.
