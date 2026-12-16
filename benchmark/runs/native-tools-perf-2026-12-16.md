# Native tool performance pass — 2026-12-16

Mac mini, macOS arm64, local release binaries, deterministic generated files only. Times below are wall-clock medians for specific fixtures, not end-to-end session speed or billed token estimates. No installed binary was replaced.

## Paired changes

| Tool and fixture | Before | After | Verification |
| --- | ---: | ---: | --- |
| piread, dense literal hits in 11.6 MB (200,000 ASCII records) | 11.181 ms | 4.462 ms | 45 paired samples per build, warm daemon; complete serialized envelopes identical. |
| piread, absent literal in the same corpus | 5.193 ms | 1.998 ms | Same run budget and output parity; malformed UTF-8 and Bengali fixtures also checked. |
| piwrite, repeating 4 KiB daemon writes | 22.617 µs | 21.736 µs | Median of five interleaved epochs of 20,000 writes per build; equivalent envelopes and file bytes. |
| outline, missing name across 16,000 synthetic definitions | 148.511 ms | 3.205 ms | 24 interleaved one-shot runs per build; stdout, stderr, and exit status identical. |
| docheck, 100 identical valid shell fences | 89.89 ms | 4.07 ms | Nine measured one-shot runs per build after three warmups; human and JSON outputs verified byte-for-byte. |

Controls: piwrite's 32 MiB one-shot peak RSS was 2,944 KiB on both builds; median latency was 6.75 versus 6.88 ms. Outline's large successful lookup was 2.647 versus 2.681 ms and full index 3.057 versus 3.118 ms. Docheck's 100 unique fences were 89.82 versus 90.01 ms; prose and malformed fences received no useful speedup. The docheck cache holds at most 256 successful checks and 64 KiB of syntax text per invocation. Failing snippets are still checked and attributed to each file.

## Remaining tools and controls

- **piedit:** 480 KB synthetic corpus, warm daemon exact edit p50 1.020 ms; stale rejection 0.507 ms. No additional speed change landed in this pass.
- **pibash:** a shell reading a static 10 MiB single-line ASCII fixture had p50 3.001 ms; the native daemon returned the result in 18.947 ms, including capture and the structured response. This fixture produced approximately 1.05 MB on the wire but 2,014 bytes of visible model text. Those quantities are not interchangeable. No output was removed to improve this measurement.
- **pidx:** forty seeded synthetic transcripts (32 MiB, 39,463 lines), ten measured samples after five warmups: cold p50 30.9 ms; unchanged warm p50 2.1 ms. The warm runs reused all 40 extracts. This compares two cache states of the same build, not a speedup from a new code change.

## Regression checks

`cargo test --workspace --release --offline --locked`: 413 passed, 0 failed, 1 ignored, across all seven workspace tools. The focused release tests and existing wrapper checks also passed for piread and piwrite. All observed output parity claims above are for the recorded synthetic fixtures and tests, not universal runtime guarantees.
