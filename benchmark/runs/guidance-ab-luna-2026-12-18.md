# Pibash guidance A/B

Two Luna low-effort trials each on four tasks. The compact variant removed
generic search and diff guidance using a benchmark-only extension.

| Variant | Passes | Scope violations | Mean | Estimated USD |
| --- | ---: | ---: | ---: | ---: |
| Current wrapper | 8/8 | 0 | 13.881 s | 0.00399878 |
| Reduced guidance | 8/8 | 0 | 16.557 s | 0.00491639 |

Removing the tips increased estimated cost by 23% in this sample. The
task-cluster interval for current minus reduced cost was negative throughout.
The wrapper retains the guidance. The sample is small and cache usage varied.

Repeat with `BENCH_ARMS=pi-wrapper,pi-wrapper-minimal` and `BENCH_TRIALS=2`.
