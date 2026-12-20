# Office Mac harness comparison

The benchmark source was pinned to [KonghaYao/harness-perf-benchmark at e89a895](https://github.com/KonghaYao/harness-perf-benchmark/tree/e89a895a27a6634bded08f93c886b1a70bb15d63).
The archive SHA-256 was `6d3b3085850a08599f2460fb579252e7aa9aecd12150d4ddc25262a0b77ee574`.
The local driver ports its 100-turn command rotation and mixed-script
Markdown generator targeting 4,096 UTF-8 bytes per turn. It uses a local
HTTP mock with chat and Responses streams. All three harnesses exited
successfully and all 100 tool results were checked for each run.

## Baseline

Office Mac arm64, macOS 26.4.1, Node 24.23.0, Pi 1.10.0 and Codex
0.178.0-alpha.5. Five serial measured runs per arm followed one warmup
per arm. Order rotates each trial. Each launch has a fresh home and a
per-arm reused temporary cache. Native uses the repository settings
with external packages omitted. Stock Pi disables extensions and
context resources. Codex uses its read-only sandbox and an isolated
configuration pointing only at the mock. Pi runs under a loopback-only
network policy. Codex requires its own sandbox because nested
`sandbox-exec` prevents its tool sandbox from starting. Its proxy
settings point external HTTP traffic to a closed local port.

Medians of individual runs are shown below. CPU is the larger of
observed cumulative tree CPU and reaped child CPU. The 100 ms sampler
can miss short-lived processes and brief peaks. CU adds CPU core-seconds
and sampled tree RSS GiB-seconds. RSS sums resident pages and can
double-count shared pages. Elapsed time is reported separately.

| Harness | CU | Peak CPU % | Peak RSS MiB | Elapsed s |
| --- | ---: | ---: | ---: | ---: |
| Stock Pi | 1.3549 | 136.06 | 239.41 | 1.1471 |
| Pi-native | 1.4503 | 139.86 | 254.44 | 1.2468 |
| Codex | 2.0811 | 93.46 | 111.97 | 2.1970 |

The [baseline receipt](pi-native-harness-upstream-baseline-2026-12-20.json)
includes per-sample traces and configuration hashes. Native is 7.0% above
stock in CU and 30.3% below Codex. Codex leads peak CPU and RSS in this
batch. These numbers do not establish a win over other published harnesses.
Only Codex was available locally as a compatible competitor. Published
scores from other hosts and versions are not directly comparable.

## Rejected candidate

The candidate deferred the full SDK import in Superbash until interactive
rendering and checked the output schema and documentation paths against
the installed SDK. The [candidate receipt](pi-native-harness-upstream-candidate-2026-12-20.json)
contains per-run measurements. The candidate was removed after measurement.

| Native | CU | Peak CPU % | Peak RSS MiB | Elapsed s |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 1.4503 | 139.86 | 254.44 | 1.2468 |
| Candidate | 1.5479 | 136.49 | 249.53 | 1.3393 |

The candidate increased median CU by 6.7% and elapsed time by 7.4%.
The small peak differences do not justify retaining it. The stock control
also varied between batches. No runtime or permission changes remain.

Fast Anything 3.1.0 quick replay `mxvg5kdy-4ebedebfe3` sampled
`wantedBranchTools` at 0.4% self time in the offline context fixture.
That sample does not support optimizing the branch scan for this workload.
No Rust port was attempted.

The Superbash parity suite passed 63 cases. Environment, daemon-exit,
large-output and startup-prefix checks passed. The existing large-output
RSS assertion skipped on its time-tool availability check. TypeScript
checking passed without invoking dependency linking.

Reproduce with the installed Pi and Codex executables on macOS.

```sh
python3 -B benchmark/pi-native-harness-compare.py --trials 5 --codex /path/to/codex
```

## Extension attribution follow-up

Two separate Office Mac batches compared stock Pi, normal pi-native,
and a diagnostic Superbash-only profile. The latter kept pi-native
settings and context resources but omitted the other explicit extension
opt-ins. Both native arms omitted external packages. Each batch used
five measured runs and one warmup per arm; all 3,000 tool results were
verified. Compare the medians within each batch, not across batches.

| Batch | Profile | CU | Peak RSS MiB | Elapsed s |
| --- | --- | ---: | ---: | ---: |
| Prototype | Stock Pi | 1.4311 | 247.06 | 1.2486 |
| Prototype | pi-native | 1.5387 | 253.67 | 1.3418 |
| Prototype | Superbash-only | 1.5234 | 231.22 | 1.2516 |
| Final driver | Stock Pi | 1.7483 | 233.08 | 1.5566 |
| Final driver | pi-native | 1.7993 | 235.73 | 1.6638 |
| Final driver | Superbash-only | 1.8114 | 232.52 | 1.5514 |

The diagnostic profile was about 7% faster in elapsed time in both
batches, but its CU was down 1.0% in one and up 0.7% in the other.
Peak RSS dropped by 22.45 MiB in the first batch and 3.21 MiB in the
second. This does not justify disabling features by default. It does
justify profiling individual extension startup and isolating time to
first request from time spent doing the 100 tool calls.

[Raw samples](pi-native-extension-attribution-2026-12-20.json)

```sh
python3 -B benchmark/pi-native-harness-compare.py --trials 5 --arms stock native superbash-only
```
