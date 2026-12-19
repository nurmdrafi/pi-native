# Superbash process-tree comparison

Five alternating trials per binary on the same macOS host used identical quiet
and active commands. The [receipt](superbash-tree-ab-2026-12-19.json) records
binary hashes and every trial. The first binary came from a temporary build
directory, and its source revision was not independently established.

| Median | First binary | Checkout binary |
| --- | ---: | ---: |
| Quiet CPU (ms) | 15.081 | 22.431 |
| Quiet sampled tree peak RSS (MiB) | 5.31 | 5.39 |
| Active CPU (ms) | 113.218 | 112.466 |
| Active sampled tree peak RSS (MiB) | 5.52 | 5.64 |
| Active sampled root peak CPU (%) | 42.39 | 45.39 |

No tree RSS or root peak CPU improvement appeared in this run. Short-lived
children and peaks between samples can be missed. CPU totals use reaped-child
accounting, while peak CPU remains root-only. Sampling targets 10 ms and adds
overhead. The checkout binary is not proven to be the fastest build.

The [published methodology notes](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/CLAUDE.md)
express memory area using binary gigabytes. Our raw CU already uses GiB-seconds,
so its numeric calculation remains unchanged. Calibration and boundary handling
still differ from the published scorer.

The managed workspace sandbox initially prevented nested `sandbox-exec`.
Running the unchanged replay through approved host execution allowed macOS to
apply the network-denial profile. Three 100-turn trials passed 300/300 checks.
The updated sampler measured median wall time 6.404 s, sampled CPU lower bound
1.250 core-s, sampled peak CPU 161.8%, peak tree RSS 224.3 MiB, and raw CU 2.590.
The binary SHA-256 was
`15d19b9dcc33f1b7b593fba685baa9fe287a053626cb764a68b24168c3aaeb56`.
These are local replay results. The CPU lower bound and differing scorer still
prevent a published leaderboard comparison. Earlier SDK receipts retain their
original sampling method.
