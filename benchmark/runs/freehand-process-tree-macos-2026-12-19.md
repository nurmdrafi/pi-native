# Freehand Pi: offline process-tree resource benchmark

December 19, 2026. Home Mac, Apple Silicon (12 logical CPUs), macOS 27.2.1,
Node 26.15.0, Pi 1.10.0, Freehand checkout at `174bb60` with the local Freehand settings.
Only Freehand Pi was run. See [the numeric results](freehand-process-tree-macos-2026-12-19.json)
for the three trial records and Superbash binary hash.

| Trial | Tool results verified | Wall time (s) | Sampled CPU (core-s, lower bound) | Peak RSS (MiB) | First active quarter RSS (MiB) | Last active quarter RSS (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 100/100 | 6.010 | 0.918 | 225.2 | 222.9 | 224.2 |
| 2 | 100/100 | 6.010 | 0.920 | 225.1 | 222.8 | 224.5 |
| 3 | 100/100 | 6.008 | 0.909 | 225.2 | 221.3 | 225.0 |
| Median | 100/100 | 6.010 | 0.918 | 225.2 | 222.8 | 224.5 |

Median time to first scripted request: **0.356 s**. Median active tool loop:
**5.563 s**. Median sampled RSS integral: **1.345 GB-s**. Each trial ran 100
commands generating 405,000 stdout bytes. Pi received 199,900 tool-result text
bytes per trial, 50.6% less than raw stdout. Those are bytes, not provider tokens.

## Conditions and interpretation

Inspired by [KonghaYao's 100-turn process-tree benchmark](https://konghayao.github.io/harness-perf-benchmark/).
Here the Pi SDK uses a fresh temporary workspace and a scripted in-process mock,
with no remote provider, no credentials, no external packages, and networking
denied. The only advertised tool was Superbash. Each command emits a unique
marker plus repetitive lines and includes a fixed 40 ms sleep so that the
100 ms sampler can observe the active process tree. The grader checked each
result's marker and error status. This measures the SDK path, not CLI/TUI
startup or interactive responsiveness.

The sampler sums resident memory across the root and observed children
using macOS process counters, with the Mach timebase checked against a timed
CPU loop. A child can start and exit between samples, so sampled CPU is a
lower bound. Summed RSS can double-count shared pages. This workload and
machine are different from the published chart, so do not merge the rankings
or reuse the chart's composite score. No token, quality, or model-latency
conclusion follows.

The active-quarter medians rose from 222.8 to 224.5 MiB (about 0.8%); peak
RSS varied by 0.1 MiB across trials. There is no material memory-growth signal
in this short synthetic workload, but this does not rule out growth in real,
longer sessions. Keep the benchmark as a baseline. Reopen optimization only
if repeat measurements show meaningful growth or a real session shows a
repeatable blocker.

Reproduce on macOS with the installed Superbash binary:

```sh
python3 -B benchmark/freehand-process-tree.py --rounds 100 --trials 3
```
