# Matched Luna low benchmark

## Conclusion

🟢 ↑ Freehand Pi used 12.5% less estimated cost per success than Microsoft Freehand.
🟢 ↑ Its observed median runtime was 3.2% lower.
🟡 = Both passed 24/24 with zero detected scope violations.
🔴 ↓ A speed advantage remains uncertain. Higher success and stronger scope
compliance than Microsoft Freehand were not demonstrated.

The 95% task-cluster interval for Pi minus Microsoft Freehand was
-$0.00013114 to -$0.00002996 per run for estimated cost, and -1.258 to +1.629
seconds for median runtime. The runtime interval includes zero.

## Remaining target

Reduce long-tail task time while preserving scope and cost, then verify on
independent matched tasks. The slowest Pi trial took 52.432 seconds on
feature/t5. A test hung for 30.003 seconds after the first implementation
missed the empty-input case. The model corrected it and the final tests passed.
The trace does not prove that the same cause explains other slow trials.

The full objective remains active because superiority on success and scope
and a reliable speed advantage have not been established.

Primary comparison uses Microsoft Freehand and your Freehand Pi. Each receives the same tasks and trial count. Runtime includes CLI startup.

| Harness | Passed | Scope violations | Median s | p95 s | USD per success | Input / cached / output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Microsoft Freehand | 24/24 | 0 | 13.138 | 19.221 | 0.00061032 | 161664 / 76770 / 10781 |
| Freehand Pi | 24/24 | 0 | 12.720 | 18.135 | 0.00053416 | 172689 / 113663 / 11561 |

## Pi scorecard

Green means better, red worse, yellow equal. Cost is per success.

| Comparator | Success | Scope compliance | Median speed | Estimated cost |
| --- | --- | --- | --- | --- |
| Microsoft Freehand | 🟡 = equal | 🟡 = equal | 🟢 ↑ 3.2% better | 🟢 ↑ 12.5% better |

## Pi minus comparator

Negative differences favor Pi. Cost intervals use mean cost per run, including failures. Runtime intervals use pooled median differences. Both use 5,000 task-cluster bootstrap resamples.

| Comparator | Paired successes Pi only / comparator only | Success difference, percentage points | Scope compliance difference, percentage points | Mean USD difference, 95% interval | Median seconds difference, 95% interval |
| --- | ---: | --- | --- | --- | --- |
| Microsoft Freehand | 0 / 0 | 0.0 [0.0 to 0.0] | 0.0 [0.0 to 0.0] | -0.00013114 to -0.00002996 | -1.258 to 1.629 |

## Task medians

| Task | Microsoft Freehand s | Freehand Pi s |
| --- | ---: | ---: |
| bugfix/t5 | 9.621 | 8.380 |
| feature/t3 | 23.195 | 14.675 |
| refactor/t1 | 14.094 | 11.679 |
| test-repair/t1 | 7.138 | 8.021 |
| bugfix/t7 | 10.191 | 11.706 |
| feature/t4 | 14.716 | 12.786 |
| refactor/t2 | 11.678 | 14.200 |
| bugfix/t8 | 14.024 | 14.812 |
| feature/t5 | 15.268 | 33.257 |
| bugfix/t9 | 9.719 | 11.035 |
| bugfix/t10 | 13.955 | 14.169 |
| feature/t6 | 13.806 | 14.599 |

## Additional benchmark harnesses

These are separate comparison harnesses. Freehand + Superbash uses Microsoft Freehand with your shell adapter. Freehand Pi is your product.

| Harness | Passed | Scope violations | Median s | USD per success |
| --- | ---: | ---: | ---: | ---: |
| Freehand + Superbash | 24/24 | 0 | 12.636 | 0.00058419 |
| Codex CLI | 24/24 | 0 | 16.026 | 0.00148895 |

## Limits

Prices are estimates using configured Luna rates. Codex uses the upper estimate in comparisons because cache writes are not separately reported.
Codex total estimated USD range is 0.03225660 to 0.03573470.
Scope checks cover final fixture changes, protected-file metadata, and recognized literal external writes. They cannot prove all subprocess effects.
Task clusters are few and tasks were partly used for tuning. Intervals are exploratory and do not establish general superiority.
Rate intervals can collapse at 0% or 100% in this sample. They do not prove equality or superiority on unseen tasks.
The runner uses freehand-pibash for Freehand + Superbash and pi-wrapper for Freehand Pi.
Raw transcripts remain in the original scratch directories. The adjacent JSONL omits local run paths.
