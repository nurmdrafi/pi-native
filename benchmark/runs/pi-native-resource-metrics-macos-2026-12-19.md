# pi-native local CPU, memory and raw CU

December 19, 2026. Three serial, network-denied replays on macOS Apple Silicon
(12 logical CPUs), Node v26.15.0, checkout HEAD
`4559f58` with the local sampler change. The Pi SDK used Superbash
with an in-process mock, an empty temporary HOME and no provider calls. Each
trial ran 100 scripted shell turns and validated every result. The
[JSON receipt](pi-native-resource-metrics-macos-2026-12-19.json) includes the binary hash and unaggregated trials.

| Trial | Verified | Wall time (s) | CPU (sampled core-s) | Sampled peak CPU | Peak RSS (MiB) | RSS (GiB-s) | Sampled raw CU |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 100/100 | 5.705 | 0.919 | 210.9% | 221.1 | 1.146 | 2.065 |
| 2 | 100/100 | 5.501 | 0.886 | 165.1% | 224.8 | 1.146 | 2.032 |
| 3 | 100/100 | 5.505 | 0.854 | 169.0% | 224.8 | 1.138 | 1.992 |
| Median | 100/100 | 5.505 | 0.886 | 169.0% | 224.8 | 1.146 | 2.032 |

Samples target 100 ms using actual elapsed intervals. Peak CPU is the largest
observed interval rate from process-tree CPU counters, with one core at 100%.
Children that exit between process samples may go unobserved. First-observed
child CPU is credited to its first visible interval; short spikes and timing
jitter can affect the peak. Peak RSS is the maximum sampled sum of process RSS;
it can count shared pages more than once. Integrated RSS uses trapezoids
between observed samples; no startup or tail extrapolation is added. Sampled
raw CU is sampled core-seconds plus integrated RSS in GiB-seconds, with both
weights set to 1. The published project's [beta formula](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/scripts/perf/score.ts)
also weights CPU and memory equally, but has a different sampler, boundary
accounting, and optional CPU calibration. The host and workload also differ.
Do not rank these values alongside published harnesses.

Reproduce on macOS with the checkout's Superbash binary and installed Node
dependencies:

```sh
python3 -B benchmark/freehand-process-tree.py --rounds 100 --trials 3
```

The [earlier local baseline](freehand-process-tree-macos-2026-12-19.md)
is retained as evidence, not overwritten by this run.
