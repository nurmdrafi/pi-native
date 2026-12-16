# Local edit-recovery pilot, 2026-12-16

Run: `node benchmark/edit-recovery/bench.mjs 60` on arm64 macOS, Node 26.15.0. Compare the registered Pi Native editor against the built-in Pi editor. Both use the same Pi reader. There are four warm-up pairs per fixture, then 60 measured pairs, alternating which editor runs first.

Each failure must leave the file unchanged. The script reads candidate windows when diagnostics locate them and otherwise reads the complete fixture. It verifies the retry from the exact returned context and compares final file bytes against the expected result. The ambiguous fixtures place the intended block first and second, respectively. Only the initial fixture write and final assertion are outside elapsed time. Output bytes count error and result text, not envelopes, prompt input, or billed tokens.

| Fixture | Verified / arm | Calls, built-in → native | Output bytes, built-in → native | p50 ms, built-in → native | p95 ms, built-in → native |
| --- | ---: | ---: | ---: | ---: | ---: |
| Exact | 60/60 | 1 → 1 | 124 → 124 | 0.127 → 0.102 | 0.163 → 0.118 |
| Ambiguous, intended first | 60/60 | 3 → 3 | 8,074 → 778 | 0.313 → 0.283 | 0.384 → 0.325 |
| Ambiguous, intended second | 60/60 | 3 → 4 | 8,074 → 1,102 | 0.313 → 0.372 | 0.394 → 0.490 |
| Stale context | 60/60 | 3 → 3 | 8,071 → 715 | 0.319 → 0.287 | 0.448 → 0.339 |

The synthetic recovery policy exposed a trade-off: a second candidate needed another read and raised p95. Try batching multiple indicated windows and compare that against a targeted literal search baseline before changing the public edit interface. These are local sub-millisecond samples, not a general speed claim. The built-in arm did not use search, other harnesses were not run, and this does not establish competitive ranking or provider-token savings.
