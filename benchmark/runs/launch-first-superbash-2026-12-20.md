# First Superbash result

Normal local Pi CLI, offline in-process scripted provider, Superbash and permission gate.
Ten alternating pairs after two warmups per arm. Each run used a fresh process,
home and temporary directory. OS file cache was uncontrolled. The candidate
combined three small guidance modules. Its runtime changes were rejected and removed.

| Phase | Baseline median / p95 (ms) | Candidate median / p95 (ms) |
| --- | ---: | ---: |
| Launch to first request | 364.81 / 480.18 | 364.88 / 408.26 |
| First request to next request after command | 22.15 / 25.10 | 22.02 / 29.71 |
| Launch to first command result | 387.42 / 503.40 | 387.35 / 427.54 |

All runs registered only Superbash and returned the same fixture text.
No repeatable median gain justified the candidate. Raw samples are in the adjacent JSON.

A separate PI_TIMING run reported 21 ms Superbash import, 11 ms gate import,
20 ms fixture-provider import and 83 ms createAgentSessionRuntime (includes
extension loading). The before_agent_start hook to first provider entry took
3.7 ms. This includes subsequent preparation, not the full prompt build.
No OS cold-cache flush, interactive terminal timing, CPU or RSS comparison was performed.
Fast Anything's isolated copy lacked bin/superbash, so its replay failed.
The normal checkout passed 47 Superbash extension tests, 63 parity checks and TypeScript.

Run the probe with `node benchmark/launch-first-superbash.mjs 10`.
Set `PROBE_TIMING=1` for diagnostic timing. The probe prints its temporary directory
and leaves isolated run files there for inspection.
