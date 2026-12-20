# Benchmarks

[README](../README.md) · [Offline checks](../benchmark/README.md) · [Historical evidence](historical-evidence.md)

Compare within a workload. Live tests measure coding outcomes, offline runs measure specific operations, and published probes measure resources. Missing evidence is not a loss.

## Matched live coding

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
| Stock Pi | 234.4 | Published only; pi-native v1 is not stock Pi |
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
