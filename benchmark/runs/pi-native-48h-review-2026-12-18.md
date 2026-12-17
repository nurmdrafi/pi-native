# pi-native: 48-hour review

Window: Dec 16, 01:26:32 to Dec 18, 01:26:32, Dhaka time. Home Mac
`dev` at `453de12`. The Git committer-date window contains 167 first-parent
commits (269 including reachable merged history). This includes tests,
documentation, and experiments later removed; it is not a count of shipped
features or a performance measure.

| Change | Measured result | Scope |
| --- | --- | --- |
| Reader, dense literal search | 11.181 to 4.462 ms p50, 2.51× faster | 45 paired warm-daemon samples; identical replies |
| Reader, deep offset | 1.831 to 0.510 ms p50, 3.59× faster | 60 paired synthetic samples at offset 195,000 |
| Shell compiler diagnostics | 1,582 to 763 GPT Luna tokens, 51.8% fewer | One matched failed build fixture; both found the exact error |
| Editor recovery | 5,369 to 4,293 GPT Luna tokens, 20.0% fewer | Two matched repairs; the deeper case cost 16.3% more |
| Compact browser flow | 2,016 to 1,405 GPT Luna tokens; 13.7 to 7.8 s | One matched live Chrome fixture, both changed intended state; raw confirmation was not graded equivalently at run time |

Sources: [reader timings](native-tools-perf-2026-12-16.md),
[shell A/B](pibash-compiler-preview-luna-home-2026-12-18.md),
[editor A/B](piedit-native-hint-luna-home-2026-12-18.md), and
[browser pilot](browser-model-ab-2026-12-17.md).

## What did not improve

- After SDK relinking, the real pi-native typecheck moved from 450 to 445 ms
  p50 and the real portfolio check from 909 to 904 ms. These small differences
  do not establish a shell speedup. See the [installed-shell report](pibash-home-project-checks-2026-12-18.md).
- Verification guidance used 1,714 vs 1,713 tokens and did not prevent
  duplicate checks in that [matched comparison](verification-receipt-luna-home-2026-12-18.md).
- The [diff navigation experiment](changed-lines-final-luna-home-2026-12-17.md)
  used 9,826 vs 9,448 tokens (+4.0%) with equal correctness. It was removed,
  along with the experimental model-facing workflow selector.
- The real-project compiler and handoff GPT Luna runs were rate-limited;
  they did not supply matched model results. There is no defensible
  aggregate percentage or across-harness winner from these measurements.

## Installed-reader check

Compared the existing Home Mac `bin/piread` with a fresh release binary
built offline from `453de12`, using the existing
`benchmark/piread-window-ab.mjs` runner. Eight fixtures, 60 alternating pairs
per fixture after five warmups. All serialized replies matched byte for byte.
Deep-window p50 was 0.481 ms installed vs 0.478 ms newly built; the
mid-window result was 0.498 vs 0.494 ms. All eight median differences were
under 1%. No reason to replace the installed reader from this evidence.

## Reliability baseline

At `453de12`, 968 JavaScript, 422 Rust, and 20 Python tests passed; one
JavaScript test was skipped and one Rust test was ignored. The JS
process-group test was run separately. Typecheck, docs, dashboard build,
and the offline upgrade preflight against Pi 1.10.0 passed. The installed
shell and documentation checker were updated separately with rollback
copies. No model calls were made for this review.
