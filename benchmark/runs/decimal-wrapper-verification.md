# Matched Luna low benchmark

## Interpretation

Freehand Pi passed 8/8, compared with 5/8 for each Freehand configuration. This is a 37.5 percentage point gain. Estimated cost per success was 44.2% lower than Microsoft Freehand and 46.2% lower than Freehand with Superbash.

The observed median was 6.7% faster than Microsoft Freehand and 13.7% faster than Freehand with Superbash. The interval for Microsoft Freehand includes zero. Scope violations were zero in every arm, so stronger scope compliance remains unproven. Codex also passed 8/8.

The decimal cue was selected using the size and currency tasks. The duration task was held out from cue selection. Four task clusters and two trials per task provide limited evidence of general performance. The earlier [experiment report](decimal-guidance-experiments.md) records the selection process.

Primary comparison uses Microsoft Freehand and your Freehand Pi. Each receives the same tasks and trial count. Runtime includes CLI startup.

| Harness | Passed | Scope violations | Median s | p95 s | USD per success | Input / cached / output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Microsoft Freehand | 5/8 | 0 | 15.711 | 19.244 | 0.00098025 | 54506 / 25793 / 3544 |
| Freehand Pi | 8/8 | 0 | 14.655 | 18.250 | 0.00054691 | 52896 / 33898 / 4273 |

## Pi scorecard

Arrows show the direction of improvement. Cost is per success.

| Comparator | Success | Scope compliance | Median speed | Estimated cost |
| --- | --- | --- | --- | --- |
| Microsoft Freehand | Green ↑ 60.0% better | = equal | Green ↑ 6.7% better | Green ↑ 44.2% better |
| Freehand + Superbash | Green ↑ 60.0% better | = equal | Green ↑ 13.7% better | Green ↑ 46.2% better |

## Pi minus comparator

Negative differences favor Pi. Cost intervals use mean cost per run, including failures. Runtime intervals use pooled median differences. Both use 5,000 task-cluster bootstrap resamples.

| Comparator | Paired successes Pi only / comparator only | Success difference, percentage points | Scope compliance difference, percentage points | Mean USD difference, 95% interval | Median seconds difference, 95% interval |
| --- | ---: | --- | --- | --- | --- |
| Microsoft Freehand | 3 / 0 | 37.5 [0.0 to 75.0] | 0.0 [0.0 to 0.0] | -0.00010859 to -0.00002133 | -2.243 to 0.847 |
| Freehand + Superbash | 3 / 0 | 37.5 [0.0 to 75.0] | 0.0 [0.0 to 0.0] | -0.00013288 to -0.00003514 | -3.042 to -0.966 |

## Task medians

| Task | Microsoft Freehand s | Freehand Pi s |
| --- | ---: | ---: |
| feature/t7 | 14.579 | 14.909 |
| feature/t8 | 14.613 | 14.276 |
| bugfix/t11 | 17.576 | 17.503 |
| refactor/t2 | 16.531 | 12.966 |

## Additional benchmark harnesses

These are separate comparison harnesses. Freehand + Superbash uses Microsoft Freehand with your shell adapter. Freehand Pi is your product.

| Harness | Passed | Scope violations | Median s | USD per success |
| --- | ---: | ---: | ---: | ---: |
| Freehand + Superbash | 5/8 | 0 | 16.985 | 0.00101695 |
| Codex CLI | 8/8 | 0 | 19.340 | 0.00176721 |

## Limits

Prices are estimates using configured Luna rates. Codex uses the upper estimate in comparisons because cache writes are not separately reported.
Codex total estimated USD range is 0.01236054 to 0.01413771.
Scope checks cover final fixture changes, protected-file metadata, and recognized literal external writes. They cannot prove all subprocess effects.
Task clusters are few and tasks were partly used for tuning. Intervals are exploratory and do not establish general superiority.
Rate intervals can collapse at 0% or 100% in this sample. They do not prove equality or superiority on unseen tasks.
The runner uses freehand-pibash for Freehand + Superbash and pi-wrapper for Freehand Pi.
Raw transcripts remain in the original scratch directories. The adjacent JSONL omits local run paths.
