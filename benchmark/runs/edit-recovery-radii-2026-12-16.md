# Locate-and-read context radius, 2026-12-16

Run `bash benchmark/edit-recovery/radii.sh 60` with a cached Cargo registry, the local Pi package, and the installed editor. The script builds isolated Rust variants offline from the checkout’s committed source. Only the context radius varies; no installed executable or runtime default is modified.

All three variants passed 240 reported fused-arm trials each at arm64 macOS and Node 26.15.0. Below are error-plus-result text bytes and elapsed p95 for the same three-call workflow in the short-anchor fixtures.

| Fixture | ±12 lines, bytes / p95 ms | ±6 lines, bytes / p95 ms | ±3 lines, bytes / p95 ms |
| --- | ---: | ---: | ---: |
| Ambiguous, intended first | 1,925 / 0.365 | 1,211 / 0.354 | 854 / 0.311 |
| Ambiguous, intended second | 1,933 / 0.323 | 1,213 / 0.309 | 854 / 0.313 |
| Stale context | 1,861 / 0.322 | 1,147 / 0.306 | 790 / 0.317 |

Going from ±12 to ±3 saved 56–58% of returned text on these fixtures, with no extra call for short anchors. But when the search marker is on the first line, ±3 missed the end of a six-line edit anchor; ±6 missed the end of a nine-line anchor. The current ±12 included through 13 lines but not 17. These are coverage tests, not model or provider-token measurements.

Do not shrink the default: it trades bytes for a possible extra read on longer edits. The supported offset/limit read can already be used when exact line bounds are known. An explicit narrower path is worth adding only if its end-to-end gains outweigh its discoverability and schema costs.
