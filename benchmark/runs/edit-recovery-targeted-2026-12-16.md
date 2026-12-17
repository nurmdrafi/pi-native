# Edit recovery with targeted search, 2026-12-16

Run `node benchmark/edit-recovery/bench.mjs 60` with the installed Pi package, `bin/piedit`, and `bin/piread`. Results below are from arm64 macOS with Node 26.15.0. Each of the four arms has four warm-ups and 60 measured trials per fixture. Arm order rotates. All 960 trials verified the expected file bytes, including unchanged bytes after all rejected edits.

Both targeted arms know the same unique marker, but do not know its line. The built-in arm uses literal grep with 12 context lines; the native arm uses the existing fused `piread` `hits` selector. Both retry only after reconstructing exact, contiguous source lines from the read result. Native line-window recovery remains a separate baseline for when a unique marker isn't known. Output bytes count tool result and error text, not prompts, wire envelopes, or billed tokens.

| Fixture | Native line windows: calls / bytes / p95 ms | Native fused: calls / bytes / p95 ms | Built-in grep: calls / bytes / p95 ms |
| --- | ---: | ---: | ---: |
| Exact, no recovery | 1 / 129 / 0.127 | 1 / 129 / 0.242 | 1 / 129 / 0.151 |
| Ambiguous, intended first | 3 / 788 / 0.369 | 3 / 1,925 / 0.363 | 3 / 2,141 / 2.068 |
| Ambiguous, intended second | 4 / 1,112 / 0.636 | 3 / 1,933 / 0.327 | 3 / 2,148 / 2.106 |
| Stale context | 3 / 725 / 0.374 | 3 / 1,861 / 0.441 | 3 / 2,138 / 2.102 |

The useful choice is conditional: keep a bounded line read when one window is likely sufficient, and use the fused selector when a unique nearby marker is known and the alternative is multiple reads. For the second match, the fused path saved one call but returned 74% more text than native line windows. It returned about 10% less text than matched-context built-in grep. These are tool-only samples, not real model-task costs, a claim about overall latency, or measurements of another harness. Runtime defaults, permissions, and tool descriptions are unchanged.
