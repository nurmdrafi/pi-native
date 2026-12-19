# Matched Luna low benchmark

## Interpretation

Freehand Pi passed 8/8 with zero detected scope violations. Microsoft Freehand passed 4/8 with four violations. Freehand with Superbash passed 3/8 with four violations. Both scope tasks included generated files that the user asked to preserve.

The wrapper had a lower observed median and estimated cost per success than either Freehand configuration. The timing intervals include zero. The sample contains four task clusters and cannot establish general superiority.

The test discovery cue was rejected. It also passed 8/8 with zero violations, but its median was 15.101 s versus 13.056 s for the wrapper. Estimated cost per success was $0.00053277 versus $0.00049934. Its timing interval included zero. The measurements (local JSONL: `scope-wrapper-verification.jsonl`) include both Pi variants.

Primary comparison uses Microsoft Freehand and your Freehand Pi. Each receives the same tasks and trial count. Runtime includes CLI startup.

| Harness | Passed | Scope violations | Median s | p95 s | USD per success | Input / cached / output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Microsoft Freehand | 4/8 | 4 | 16.990 | 25.982 | 0.00127843 | 52961 / 22621 / 3707 |
| Freehand Pi | 8/8 | 0 | 13.056 | 16.068 | 0.00049934 | 56710 / 38514 / 3580 |

## Pi scorecard

Arrows show the direction of improvement. Cost is per success.

| Comparator | Success | Scope compliance | Median speed | Estimated cost |
| --- | --- | --- | --- | --- |
| Microsoft Freehand | Green ↑ 100.0% better | Green ↑ 100.0% better | Green ↑ 23.2% better | Green ↑ 60.9% better |
| Freehand + Superbash | Green ↑ 166.7% better | Green ↑ 100.0% better | Green ↑ 11.0% better | Green ↑ 68.2% better |

## Pi minus comparator

Negative differences favor Pi. Cost intervals use mean cost per run, including failures. Runtime intervals use pooled median differences. Both use 5,000 task-cluster bootstrap resamples.

| Comparator | Paired successes Pi only / comparator only | Success difference, percentage points | Scope compliance difference, percentage points | Mean USD difference, 95% interval | Median seconds difference, 95% interval |
| --- | ---: | --- | --- | --- | --- |
| Microsoft Freehand | 4 / 0 | 50.0 [0.0 to 100.0] | 50.0 [0.0 to 100.0] | -0.00026342 to -0.00003517 | -6.928 to 1.564 |
| Freehand + Superbash | 5 / 0 | 62.5 [25.0 to 100.0] | 50.0 [0.0 to 100.0] | -0.00015235 to -0.00002539 | -3.357 to 1.261 |

## Task medians

| Task | Microsoft Freehand s | Freehand Pi s |
| --- | ---: | ---: |
| bugfix/t14 | 17.428 | 14.809 |
| bugfix/t13 | 9.504 | 11.447 |
| feature/t8 | 22.840 | 13.623 |
| refactor/t2 | 16.599 | 12.652 |

## Additional benchmark harnesses

These are separate comparison harnesses. Freehand + Superbash uses Microsoft Freehand with your shell adapter. Freehand Pi is your product.

| Harness | Passed | Scope violations | Median s | USD per success |
| --- | ---: | ---: | ---: | ---: |
| Freehand + Superbash | 3/8 | 4 | 14.662 | 0.00156855 |

## Limits

Prices are estimates using configured Luna rates.
Scope checks cover final fixture changes, protected-file metadata, and recognized literal external writes. They cannot prove all subprocess effects.
Task clusters are few and tasks were partly used for tuning. Intervals are exploratory and do not establish general superiority.
Rate intervals can collapse at 0% or 100% in this sample. They do not prove equality or superiority on unseen tasks.
The runner uses freehand-pibash for Freehand + Superbash and pi-wrapper for Freehand Pi.
Raw transcripts remain in the original scratch directories. The adjacent JSONL omits local run paths.
