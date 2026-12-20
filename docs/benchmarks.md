# Benchmarks

[README](../README.md) · [Offline checks](../benchmark/README.md) · [Historical evidence](historical-evidence.md)

Compare within a workload. Live tests measure coding outcomes, offline runs measure specific operations, and published probes measure resources. Missing evidence is not a loss.

## Matched live coding: 25 fixtures, Luna Medium

The [December 20 matched run](../benchmark/runs/pi-native-codex-luna-medium-expanded-2026-12-20.md)
compared pi-native with the Codex desktop-bundled app-server on the same 25
fixtures. Both passed all 25. pi-native used 87.7% fewer total tokens and 64.6%
fewer uncached input tokens, but 39.6% more output tokens. Cache reads drive
most of the total-token difference. These are reported tokens, not cost.

<picture>
  <source media="(max-width: 600px)" srcset="assets/benchmarks/matched-luna-medium-mobile.svg">
  <img src="assets/benchmarks/matched-luna-medium.svg" width="768" alt="Four panels comparing total, uncached input, output tokens, and median time. Both harnesses passed 25 of 25.">
</picture>

The [six-run Superbash prompt comparison](../benchmark/runs/superbash-named-file-live-2026-12-20.md)
did not reproduce a clipped read or demonstrate a live saving. The experimental
guidance was reverted; the [offline fixture](../benchmark/runs/superbash-named-file-context-2026-12-20.md)
remains reproducible and is not a claim about provider tokens.

## Matched live coding: 24 trials, Luna Low

December 18, 2026. GPT-6-Luna Low, 24 trials per arm. The earlier pi-native configuration predates the current checkout; its run report does not identify an exact pi-native commit.

<picture>
  <source media="(max-width: 600px)" srcset="assets/benchmarks/matched-runtime-mobile.svg">
  <img src="assets/benchmarks/matched-runtime.svg" alt="Observed median task time: pi-native 12.720 s, Microsoft FreeHand 13.138 s, Codex CLI 16.026 s." width="586">
</picture>

| Harness | Passed | Scope violations detected | Median | p95 | Estimated USD / pass | Cost index |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| pi-native | 24/24 | 0 | 12.720 s | 18.135 s | $0.00053416 | 100.0 |
| Microsoft FreeHand | 24/24 | 0 | 13.138 s | 19.221 s | $0.00061032 | 87.5 |
| Codex CLI | 24/24 | 0 | 16.026 s | — | $0.00148895 | 35.9 |

Cost index is 100 × the lowest estimate ÷ each estimate for this run. A dash marks an unreported value.

Codex shows the upper cost estimate because cache writes were not reported separately. Runtime includes CLI startup. The speed advantage over Microsoft FreeHand was inconclusive; for example, pi-native was slower on feature/t5 (33.257 s vs 15.268 s task median). The source also records a separate shell-backend experiment; it is not a separate harness in this table. [Task-level results, uncertainty, and limits](../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md).

| Run total | pi-native | Microsoft FreeHand |
| --- | ---: | ---: |
| Total input tokens | 172,689 | 161,664 |
| Cached input tokens | 113,663 | 76,770 |
| Uncached input tokens (difference) | 59,026 | 84,894 |
| Output tokens | 11,561 | 10,781 |

Earlier v1 and v2 pi-native builds both passed 6/6. Input tokens: **115,259 → 38,084**; mean time: **17.06 → 10.57 s**. The older build used the SDK and the newer one the CLI. [Version comparison and limitations](../benchmark/runs/main-v1-vs-freehand-v2.md).

## Offline startup and scripted tasks

### Matched local resource replay

The [same-machine 100-turn comparison](../benchmark/runs/pi-native-harness-comparison-2026-12-20.md)
used five measured runs per harness. Stock Pi led wall time and whole-run
score; Codex CLI led sampled peak CPU and peak RSS. All results were verified
against the same local mock provider. No live model calls were made.

<picture>
  <source media="(max-width: 600px)" srcset="assets/benchmarks/matched-resource-replay-mobile.svg">
  <img src="assets/benchmarks/matched-resource-replay.svg" width="768" alt="Four panels comparing median elapsed time, whole-run score, peak CPU, and peak memory for stock Pi, Pi Native, and Codex CLI.">
</picture>

A [two-batch follow-up](../benchmark/runs/pi-native-startup-phases-2026-12-20.md)
located a 62–69 ms gap before the first mock request. The 100-tool loop showed
no repeatable gap. Disabling extensions in disposable profiles did not
consistently reduce total wall time; the default profile was left intact.

Regenerate the two matched charts: `python3 scripts/render-current-benchmarks.py`.

### Interactive terminal latency

In [20 paired offline PTY runs](../benchmark/runs/pi-interactive-terminal-latency-2026-12-20.md),
pi-native reached a usable prompt in 429 ms median versus stock Pi's 379 ms.
After Enter, first visible output took 55 ms versus 53 ms. This measures the
interactive Pi session with a scripted provider, not a remote model or a
terminal emulator's compositor.

### Superbash rolling output

On a 36 MB synthetic test log, the rolling-tail change reduced median CPU time
from 82.643 ms to 69.588 ms and wall time from 85.160 ms to 75.765 ms.
Full recovery matched and small-command checks were approximately unchanged.
These local results cover this workload only. See the
[report and reproduction steps](../benchmark/runs/superbash-rolling-tail.md).

<picture>
  <source media="(max-width: 600px)" srcset="assets/benchmarks/offline-cli-startup-mobile.svg">
  <img src="assets/benchmarks/offline-cli-startup.svg" alt="Fresh CLI help median: Oh My Pi 13.5 ms, Codex CLI 16.8 ms, Claude Code 22.7 ms, pi-native entry 146.4 ms." width="586">
</picture>

| Entry point | Fresh `--help` p50 | Reused-home p50 |
| --- | ---: | ---: |
| Oh My Pi | 13.5 ms | 13.7 ms |
| Codex CLI | 16.8 ms | 17.0 ms |
| Claude Code | 22.7 ms | 22.9 ms |
| pi-native entry | 146.4 ms | 106.8 ms |

[Raw local timings](../benchmark/runs/cli-frontdoor-macos.json). Help opens no session and executes no model or tool. On separate fixed fixtures, Pi and Claude Code both passed 27/27; Pi medians were 439–443 ms and Claude Code medians 149–150 ms. Oh My Pi passed 15/15 in a separate batch. [Scripted task details](../benchmark/competitor-scorecard.md).

## Published resource coverage

[Published resource benchmark](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results), frozen snapshot. Scripted provider; mixed machines, versions, and batches. This is not a ranking against pi-native.

<picture>
  <source media="(max-width: 600px)" srcset="assets/benchmarks/published-peak-rss-mobile.svg">
  <img src="assets/benchmarks/published-peak-rss.svg" alt="Published peak resident memory for 13 harnesses. The table below provides the data and identifies which harnesses also have local comparative evidence." width="586">
</picture>

| Harness | Published peak memory (MiB) | Direct evidence against pi-native |
| --- | ---: | --- |
| ccode | 4.4 | Published only; Linux probe |
| peri | 71.7 | Published only |
| Grok Build | 102.6 | Published only; separate batch |
| Codex CLI | 163.7 | Matched live and local CLI startup |
| Hermes Agent | 201.1 | Published only; separate batch |
| Antigravity CLI | 225.1 | Published only; separate batch |
| DeepSeek Harness | 231.2 | Published only |
| Stock Pi | 234.4 | Separate matched local resource replay |
| Claude Code | 351.0 | Local CLI startup and scripted tasks |
| Kimi Code | 603.6 | Published only; separate batch |
| Cline | 706.1 | Published only; separate batch |
| OpenCode v2 | 849.6 | Published only; separate batch |
| MiniMax Code | 892.0 | Published only |

The integration list also names OpenCode v1, Qwen Code and GitHub Copilot CLI.
The published results table has no rows for those three. The source calls the column MB, but its [chart generator](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/scripts/perf/gen-chart-data.ts#L379-L381) divides bytes by 1,048,576. Both the table and chart use MiB without changing the published numbers.

### Sibling and adjacent harnesses

| Harness | Evidence in this report |
| --- | --- |
| Microsoft FreeHand | Matched live results above |
| Oh My Pi | Matched local CLI help and a separate scripted replay batch |
| Pi-Bolt | No matched run recorded here; upstream compilation-focused project |
| nwyin/pi-freehand | No matched run recorded here; separate harness using Pi libraries |

The [README benchmarks](../README.md#benchmarks) summarize the matched comparisons. The internal v1-vs-v2 run compares two pi-native snapshots;
it is not a control against stock Pi.

In a separate local SDK replay, pi-native verified **300/300** scripted responses. Median results per 100 turns: **5.505 s**, **169.0%** sampled peak CPU, **224.8 MiB** peak process-tree RSS, and **2.032 sampled raw CU**. No competitor was run under those conditions. [Reproduction details](../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md).

Regenerate the graphs with `python3 scripts/render-harness-comparison.py`. Record harness versions, host, model and reasoning settings, trial counts, independent checks, and failures before adding a claim. Separate measured tokens, estimated charges, and offline byte counts.

## Historical Superbash measurements

The [Superbash runner comparison](../benchmark/runs/superbash-runner-ab-2026-12-19.json)
uses five alternating trials per version on macOS ARM64. The baseline is
`5b5e249` and the comparison includes the runner and compression changes. Values
are medians.

| Local workload | Total CPU, before → after | Sampled root peak CPU, before → after |
| --- | --- | --- |
| Quiet shell | 11.218 → 7.292 ms | 14.11% → 17.26% |
| 20 output bursts | 74.981 → 53.888 ms | 24.45% → 21.32% |

Total CPU includes reaped child processes. The root peak uses 10 ms samples,
so short spikes can be missed. Quiet total CPU fell 35.0%, while its sampled
peak rose. Active total CPU fell 28.1%. Results vary with host load. The [benchmark script](../benchmark/superbash-runner-ab.py) accepts
baseline and updated release binaries. Tool guidance fell from 806 to 779
characters, or 202 to 195 tokens using Pi's character-based estimate. These
local trials did not measure provider input, output, cost or coding pass rate.

A [ten-trial repeat](../benchmark/runs/superbash-runner-repeat-2026-12-19.json)
found quiet CPU 20.920 → 13.433 ms and active CPU 99.242 → 73.232 ms.
Sampled peak CPU fell in both workloads in that repeat, while the five-trial
quiet peak above rose. These short-window peaks vary with host load.

An additional [shell lookup comparison](../benchmark/runs/superbash-shell-lookup-ab-2026-12-19.json)
measured 177.730 → 176.324 ms CPU per 100 launches after skipping an
unneeded PATH scan. The 0.8% difference is small and may reflect noise.
Use `--launches 100` with the script to repeat this comparison.

The [output fixtures](../benchmark/runs/superbash-output-fixture-2026-12-19.json)
use `--output-fixture`. A successful run of 300 identical progress lines
returned a 132-byte preview versus 682 bytes before, an 80.6% reduction.
Both versions recovered all 4,500 raw bytes. `seq 1 5000` remained at a
242-byte preview. Structured output remained unchanged for both fixtures.

For an 18,432,000-byte repeated-output spill, the
[streaming comparison](../benchmark/runs/superbash-streaming-ab-2026-12-19.json)
measured 117.848 → 95.872 ms median CPU across five trials against `5b5e249`.
The sampled Superbash peak RSS was 2.70 → 2.62 MiB.
Both versions recovered the exact output. Repeat with `--large-output-fixture`.
CPU includes child processes and the 10 ms RSS samples can miss peaks.

The [Pi tool-response comparison](../benchmark/runs/superbash-model-output-ab-2026-12-19.json)
also checks the actual extension response. For 300 identical progress lines,
normalized text fell from 631 to 70 bytes, or 158 to 18 estimated tokens.
Recovery paths are replaced with `<recovery>` for comparison. `seq 1 5000`
remained at 46 estimated tokens. Run `node benchmark/superbash-model-output-ab.mjs`
with baseline and updated binary paths to repeat the check. Pi's estimate uses
characters divided by four and does not measure provider token usage.

The [offline regression comparison](../benchmark/runs/superbash-regression-ab-2026-12-19.json)
also matched baseline search recovery, resource expansion, Node failure details
and TypeScript diagnostics. The Node and TypeScript preview benchmarks accept
`--non-regression` with baseline and updated binary paths to check retained
diagnostics. These checks do not establish unchanged live coding pass rates or
provider costs. Sampled quiet peak CPU increased in the runner comparison above.

The [hairline skill recheck](../benchmark/runs/superbash-global-skill-recheck-2026-12-19.json)
compares rendered Pi prefixes in isolated homes. Default tools produced the same
1,055 estimated tokens with the skill enabled or disabled. With `read` enabled,
disabling the skill reduced the prefix from 1,456 to 1,253 estimated tokens.
The repeated runner test also showed higher active CPU and peak CPU in this
batch. These measurements do not establish a single benchmark score.
