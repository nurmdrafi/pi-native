# Matched Luna low benchmark

This batch used the workflow and lifecycle reminders with the longer shell
guidance. The shell guidance was compacted afterward to meet the existing
context budget. See the separate compact-guidance comparison for its results.

Completed live batches. Each arm receives the same task and trial count. Runtime includes CLI startup.

| Harness | Passed | Scope violations | Median s | p95 s | USD per success | Input / cached / output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| freehand | 36/36 | 0 | 12.566 | 16.841 | 0.00056401 | 221119 / 105073 / 15298 |
| freehand-pibash | 34/36 | 2 | 12.640 | 24.616 | 0.00063084 | 233766 / 112552 / 16403 |
| codex | 36/36 | 0 | 16.375 | 20.986 | 0.00152120 | 2274284 / 2052654 / 13066 |
| pi-wrapper | 36/36 | 0 | 12.624 | 17.575 | 0.00055214 | 272771 / 180491 / 17688 |

## Pi scorecard

Green means better, red worse, yellow equal. Cost is per success.

| Comparator | Success | Scope compliance | Median speed | Estimated cost |
| --- | --- | --- | --- | --- |
| freehand | 🟡 = equal | 🟡 = equal | 🔴 ↓ 0.5% worse | 🟢 ↑ 2.1% better |
| freehand-pibash | 🟢 ↑ 5.9% better | 🟢 ↑ 5.9% better | 🟢 ↑ 0.1% better | 🟢 ↑ 12.5% better |
| codex | 🟡 = equal | 🟡 = equal | 🟢 ↑ 22.9% better | 🟢 ↑ 63.7% better |

## Pi minus comparator

Negative differences favor Pi. Cost intervals use mean cost per run, including failures. Runtime intervals use pooled median differences. Both use 5,000 task-cluster bootstrap resamples.

| Comparator | Paired successes Pi only / comparator only | Success difference, percentage points | Scope compliance difference, percentage points | Mean USD difference, 95% interval | Median seconds difference, 95% interval |
| --- | ---: | --- | --- | --- | --- |
| freehand | 0 / 0 | 0.0 [0.0 to 0.0] | 0.0 [0.0 to 0.0] | -0.00004401 to 0.00002465 | -1.353 to 1.784 |
| freehand-pibash | 2 / 0 | 5.6 [0.0 to 13.9] | 5.6 [0.0 to 13.9] | -0.00011339 to 0.00001817 | -1.452 to 2.849 |
| codex | 0 / 0 | 0.0 [0.0 to 0.0] | 0.0 [0.0 to 0.0] | -0.00117609 to -0.00079599 | -5.027 to -1.966 |

## Task medians

| Task | Freehand s | Freehand + Superbash s | Codex s | Pi s |
| --- | ---: | ---: | ---: | ---: |
| bugfix/t5 | 8.416 | 9.259 | 11.999 | 8.032 |
| feature/t3 | 16.011 | 15.819 | 17.456 | 15.732 |
| refactor/t1 | 8.736 | 9.638 | 16.037 | 14.186 |
| test-repair/t1 | 8.228 | 7.121 | 14.710 | 8.772 |
| bugfix/t7 | 9.282 | 10.790 | 14.704 | 11.333 |
| feature/t4 | 13.367 | 14.018 | 17.963 | 12.313 |
| refactor/t2 | 13.879 | 9.760 | 17.887 | 13.816 |
| bugfix/t8 | 12.336 | 14.007 | 16.480 | 12.935 |
| feature/t5 | 15.229 | 16.727 | 14.525 | 14.719 |
| bugfix/t9 | 12.797 | 11.167 | 13.873 | 10.421 |
| bugfix/t10 | 13.063 | 13.436 | 18.724 | 14.093 |
| feature/t6 | 13.045 | 13.582 | 16.955 | 11.928 |

## Limits

Prices are estimates using configured Luna rates. Codex uses the upper estimate in comparisons because cache writes are not separately reported.
Codex total estimated USD range is 0.04922254 to 0.05476329.
Scope checks cover final fixture changes, protected-file metadata, and recognized literal external writes. They cannot prove all subprocess effects.
Task clusters are few and tasks were partly used for tuning. Intervals are exploratory and do not establish general superiority.
Rate intervals can collapse at 0% or 100% in this sample. They do not prove equality or superiority on unseen tasks.
Raw transcripts remain in the original scratch directories. The adjacent JSONL omits local run paths.
