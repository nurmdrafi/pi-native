# Benchmarks

[README](../README.md) · [Offline checks](../benchmark/README.md) · [Historical evidence](historical-evidence.md)

Compare within a workload. Live tests measure coding outcomes, offline runs measure specific operations, and published probes measure resources. Missing evidence is not a loss.

## Matched live coding

December 18, 2026. GPT-6-Luna Low, 24 trials per arm. The earlier pi-native configuration predates the current checkout; its run report does not identify an exact pi-native commit.

![Observed median task time: pi-native 12.720 s, Microsoft FreeHand 13.138 s, shell experiment 12.636 s, Codex CLI 16.026 s.](assets/benchmarks/matched-runtime.svg)

| Harness | Passed | Scope violations detected | Median | Estimated USD / pass |
| --- | ---: | ---: | ---: | ---: |
| pi-native | 24/24 | 0 | 12.720 s | $0.00053416 |
| Microsoft FreeHand | 24/24 | 0 | 13.138 s | $0.00061032 |
| Microsoft FreeHand (shell experiment) | 24/24 | 0 | 12.636 s | $0.00058419 |
| Codex CLI | 24/24 | 0 | 16.026 s | $0.00148895 |

The shell experiment swapped in Superbash without switching to pi-native. Codex shows the upper cost estimate because cache writes were not reported separately. Runtime includes CLI startup. The speed advantage over Microsoft FreeHand was inconclusive; for example, pi-native was slower on feature/t5 (33.257 s vs 15.268 s task median). [Task-level results, uncertainty, and limits](../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md).

| Run total | pi-native | Microsoft FreeHand |
| --- | ---: | ---: |
| Total input tokens | 172,689 | 161,664 |
| Cached input tokens | 113,663 | 76,770 |
| Uncached input tokens (difference) | 59,026 | 84,894 |
| Output tokens | 11,561 | 10,781 |

Earlier v1 and v2 pi-native builds both passed 6/6. Input tokens: **115,259 → 38,084**; mean time: **17.06 → 10.57 s**. The older build used the SDK and the newer one the CLI. [Version comparison and limitations](../benchmark/runs/main-v1-vs-freehand-v2.md).

## Offline startup and scripted tasks

![Fresh CLI help median: Oh My Pi 13.5 ms, Codex CLI 16.8 ms, Claude Code 22.7 ms, pi-native entry 146.4 ms.](assets/benchmarks/offline-cli-startup.svg)

| Entry point | Fresh `--help` p50 | Reused-home p50 |
| --- | ---: | ---: |
| Oh My Pi | 13.5 ms | 13.7 ms |
| Codex CLI | 16.8 ms | 17.0 ms |
| Claude Code | 22.7 ms | 22.9 ms |
| pi-native entry | 146.4 ms | 106.8 ms |

[Raw local timings](../benchmark/runs/cli-frontdoor-macos.json). Help opens no session and executes no model or tool. On separate fixed fixtures, Pi and Claude Code both passed 27/27; Pi medians were 439–443 ms and Claude Code medians 149–150 ms. Oh My Pi passed 15/15 in a separate batch. [Scripted task details](../benchmark/competitor-scorecard.md).

## Published resource coverage

[Published resource benchmark](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results), frozen snapshot. Scripted provider; mixed machines, versions, and batches. This is not a ranking against pi-native.

![Published peak resident memory for 13 harnesses. The table below provides the data and identifies which harnesses also have local comparative evidence.](assets/benchmarks/published-peak-rss.svg)

| Harness | Published peak RSS (MiB) | Direct evidence against pi-native |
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

Outside that cohort, Microsoft FreeHand has matched live results and Oh My Pi has local startup and scripted results. No matched result for nwyin/pi-freehand is included here.

In a separate local sample, pi-native verified **300/300** scripted responses at **6.010 s** median per 100 and **225.2 MiB** median peak process-tree RSS. No competitor was run under those conditions. [Reproduction details](../benchmark/runs/freehand-process-tree-macos-2026-12-19.md).

Regenerate the graphs with `python3 scripts/render-harness-comparison.py`. Record harness versions, host, model and reasoning settings, trial counts, independent checks, and failures before adding a claim. Separate measured tokens, estimated charges, and offline byte counts.
