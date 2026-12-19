# Harness measurements — 2026-11-29

Historical report: the retired benchmark fixtures are linked at their last pre-retirement commit. The results below describe the old profile.

Darwin arm64, Node 24.3.0, Pi 1.7.0, checkout `028ee95`. These are local workload measurements, not model round-trip times. No runtime settings, coverage rules, or dispatch behavior changed.

## 1. Reader-bypass hints

A second scan of 984 stored sessions reproduced the [pre-change baseline](../HARNESS-CHECKLIST.md): two sessions had assistant activity after the hint commit, with no reader-bypass block or exact hint. The post-reload denominator is zero, so there is no estimate of retry improvement. Keep this open until exact-hint results appear in logs; compare next-batch same-path/same-window reads and same-family reblocks within model and command-shape groups. These outcomes are not original-task completion.

## 2. Read payloads

Joined calls to results by ID in the 100 sessions returned by `pidx`. Grouped successful reads by requested shape. An identical resend on a different assistant batch is a repeat candidate, not proof the second result was unnecessary.

| `piread` shape | Successes | Result text bytes | Results ≥4 KiB | Repeat candidates | Repeat bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Explicit window | 2,513 | 6,322,775 | 358 | 2 | 1,249 |
| Fused hits | 1,342 | 3,491,677 | 233 | 5 | 12,603 |
| Default | 57 | 173,869 | 20 | 0 | 0 |

Windows accounted for 63% of successful read bytes. Of 2,513 windows, 2,488 gave a numeric limit (median 53, p95 180 lines); 25 gave only the offset. Exact resends represented about 0.14% of successful read bytes, so eliminating them alone would not address the bulk of output.

- **Known target:** ran the real `piread` extension on 24 paired targets across four TypeScript and Rust files, comparing `content[].text` as in the [model-visible benchmark](https://github.com/nurmdrafi/pi-native/blob/7983101a5ab2b5462c51f92f84adbd3f0606e216/tests/tools/bench/model-visible-baseline.mjs). Centered windows of 53 versus 20 lines returned 53,024 versus 22,092 bytes (58% less); both preserved all five exact source lines at every target. This verifies anchor retrieval, not arbitrary task completion. A 20-line window cannot replace a larger span when the task actually needs it.
- **Known symbol and file:** reran the [lookup fixture](https://github.com/nurmdrafi/pi-native/blob/7983101a5ab2b5462c51f92f84adbd3f0606e216/tests/tools/bench/locate-read/proto.py): 27 tasks, no fixture-reported misses. Fused hits used 76,573 bytes and 27 calls versus 81,479 bytes and 46 calls for separate search and window reads, and 291,882 bytes and 42 calls for paged reads. The fixture counts CLI payloads and uses a simple hit criterion; it does not measure live model completion.
- **Baseline check:** the [checked-in model-visible comparator](https://github.com/nurmdrafi/pi-native/blob/7983101a5ab2b5462c51f92f84adbd3f0606e216/tests/tools/bench/model-visible-baseline.mjs) reported six increases with the host temp path. Matching the snapshot's shorter temp root left one increase, the overlapping-edit rejection (132 to 301 B); no successful read case grew. The snapshot was not updated to hide this difference. Follow-up: the benchmark now normalizes temp prefixes and uses two real overlapping anchors. The old fixture had two missing anchors. The portable comparison passes without changing the snapshot or runtime diagnostics.

Use a tight explicit window when the needed span is known and `hits` when the file and search literal are known. Keep wider windows for required edit anchors and context. No automatic clamp or coverage change is justified by these fixtures.

## 3. Startup, resume, and compaction

Seven interleaved fresh processes per arm, using a scratch checkout, isolated agent directory and synthetic histories. Readiness is process spawn to the first successful RPC `get_state` response. No provider or MCP traffic. The full measured profile includes local resource discovery, five native tool extensions and permission-gate; it is not interactive TUI readiness or an arbitrary third-party package profile.

| Profile / history | p50 ms | p95 ms |
| --- | ---: | ---: |
| Bare / fresh | 185.9 | 199.0 |
| Resources only / fresh | 208.8 | 274.1 |
| Resources and tools / fresh | 219.2 | 226.2 |
| Resources, tools and gate / fresh | 226.5 | 234.1 |
| No gate / 5 read pairs | 223.2 | 268.0 |
| Gate / 5 read pairs | 231.8 | 246.9 |
| No gate / 5,000 read pairs | 255.6 | 258.5 |
| Gate / 5,000 read pairs | 349.7 | 378.2 |
| Gate / 5,000 pairs, 50 retained after compaction | 270.3 | 839.6 |

Differences between fresh medians were about 23 ms for resources, 10 ms for tools and 7 ms for gate. Adding the gate to long resume cost 94 ms at the median (about 87 ms above its fresh cost), consistent with replay cost. These are paired-profile comparisons, not direct phase timers; the seven-sample p95 is the maximum and sensitive to outliers. If long resume becomes a common bottleneck, profile replay with representative histories before changing freshness or trust behavior.

One offline context probe per mode: auto-compaction off with an uncompacted history returned 10,002 messages / 4,393,058 serialized context bytes; auto-compaction on with a prewritten summary returned 102 messages / 44,192 bytes. The compacted context preserved the early and late required markers and omitted the unsummarized early example. These are context bytes, not provider prompt tokens. The fixture did not generate the summary or test live model continuity; do not change compaction defaults on this evidence.

## 4. Native dispatch tails

Timed extension `execute` outside the gate, using isolated binaries and validated fixture results. Cold calls reset the daemon; warm calls reused it. The forced-failure shim rejected `--serve` and delegated one-shot calls to the real binary. Fixture preparation and result assertions were outside per-call timing. Nearest-rank p50 and p95, milliseconds:

| Workload | n | p50 | p95 | One-shot launches |
| --- | ---: | ---: | ---: | ---: |
| `piread` tiny, cold / warm | 20 each | 1.87 / 0.07 | 3.27 / 0.13 | 0 |
| `piedit` tiny, cold / warm | 20 each | 2.02 / 0.22 | 3.15 / 0.29 | 0 |
| `pibash` tiny, cold / warm | 20 each | 3.95 / 1.93 | 5.41 / 2.79 | 0 |
| `piread` forced fallback | 20 | 8.10 | 12.73 | 20 |
| `piedit` forced fallback | 20 | 8.26 | 12.36 | 20 |
| `pibash` forced fallback | 20 | 10.07 | 15.31 | 20 |
| `piread` unique hit, 8 MiB | 20 | 23.43 | 25.06 | 0 |
| `piedit` exact rewrite, 1 MiB | 20 | 4.32 | 5.59 | 0 |
| Concurrent shell calls, 4,096 lines each, eight at a time | 160 | 21.93 | 40.22 | 0 |
| Concurrent shell batches, elapsed per eight calls | 20 | 37.64 | 44.77 | — |

No fallback in 320 normal timed calls; all 60 injected failures used one-shot and returned the expected result. This is a fixture rate, not production reliability. Concurrent shell and large fused reads had the highest observed tails; the sample does not establish a sustained bottleneck or warrant a dispatch change. The native parity and fused-read suites passed when serialized in scratch because their fault tests share binaries.
