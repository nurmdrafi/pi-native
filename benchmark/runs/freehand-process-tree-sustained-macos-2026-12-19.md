# Freehand Pi: 500-call sustained resource check

Same Home Mac, SDK profile, Superbash binary, network-disabled mock, and 100 ms
process-tree sampling as the [100-call baseline](freehand-process-tree-macos-2026-12-19.md).
This checks whether a longer replay materially increases resource use.
[Numeric results](freehand-process-tree-sustained-macos-2026-12-19.json).

| Trial | Checks | Wall (s) | Sampled CPU lower bound (core-s) | Peak RSS (MiB) | Active RSS first → last quarter (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 500/500 | 29.106 | 2.939 | 226.0 | 224.2 → 216.0 |
| 2 | 500/500 | 28.810 | 2.883 | 225.6 | 223.7 → 215.3 |
| 3 | 500/500 | 29.110 | 2.900 | 225.2 | 221.4 → 223.0 |
| Median | 500/500 | 29.106 | 2.900 | 225.6 | 223.7 → 216.0 |

Across 1,500 verified responses there was no material sustained RSS increase.
The median peak was **225.6 MiB vs 225.2 MiB** in the 100-call baseline
(+0.4 MiB). In two trials the last-quarter median fell; it rose by 1.6 MiB
in the third. This is a synthetic replay, not a leak proof for live sessions.

## Published results, for context

Compare the **100-call** Freehand run to the [published 100-call report](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results),
not the 500-call timing. The published formatter divides bytes by 1024², so
its reported “MB” values are shown below as MiB.
[Published unit implementation](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/scripts/perf/score.ts).

| Profile | Peak process-tree RSS (MiB) |
| --- | ---: |
| Freehand Pi v2, local SDK replay | 225.2 |
| Stock Pi 0.85.1, published | 234.4 |
| Codex CLI 0.155.1, published | 163.7 |
| Claude Code 2.1.277, published | 351.0 |
| Antigravity CLI 1.2.7, published separate batch | 225.1 |
| peri 3.17.0, published | 71.7 |

Numbers are descriptive, not head-to-head: the Macs, runtime versions, and
launch paths differ. Freehand caps approximately 4 KB of raw command output
to about 2 KB of returned text; the published harnesses use a different
script and result surface. Do not rank CPU or CU across these runs: the
published scorer includes calibration and reaped-child accounting, while
the local run reports a sampled lower bound. No CPU, RSS, or token win
against another harness is established here.

Reproduce locally: `python3 -B benchmark/freehand-process-tree.py --rounds 500 --trials 3`.
Do not set a memory optimization goal based on these results alone.
