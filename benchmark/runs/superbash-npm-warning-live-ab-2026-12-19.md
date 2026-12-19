# Freehand Pi live A/B: noisy npm TypeScript repair

One GPT-6-Luna low trajectory per arm on Home Mac using Pi 1.10.0.
Same prompt, clean source, build noise, independent grader, and local shell
relay. Only the Superbash binary differed. The relay's shell sandbox denied
network access in both arms. Two setup attempts stopped before authentication
or a provider request; precisely the two reported trajectories reached the
provider. Neither arm was installed during the comparison.

| Measure | Installed Superbash | npm-warning candidate |
| --- | ---: | ---: |
| Independent compile and behavior checks | Pass | Pass |
| First preview showed TS2322 | No | Yes |
| Recovery log reads | 2 | 0 |
| Shell calls | 6 | 4 |
| Assistant turns | 7 | 5 |
| Total input tokens | 14,456 | 8,990 |
| Uncached input tokens | 2,754 | 2,346 |
| Output tokens | 411 | 301 |
| Elapsed before grading | 21.184 s | 12.711 s |
| Estimated API-equivalent cost | $0.00059792 | $0.00045154 |

Both only changed `src/retry.ts`. The candidate used **37.8% fewer total input
tokens**, **14.8% fewer uncached input tokens**, and **40.0% less time** in this
one matched pair. The visible diagnostic and absence of recovery reads are
the strongest evidence: cache and timing variance can affect the size of the
other differences. Cost is estimated, not an invoice. No whole-harness win is
inferred. The [offline report](superbash-npm-warning-flood-2026-12-19.md)
describes the byte-identical raw-log check.

Keep the narrow warning-priority rule and regression test on `freehand`. The
binary was not installed as part of this A/B.

## Home Mac rollout

Installed the exact tested candidate on December 19 after approval. A clean
Superbash process exposed TS2322 where the prior binary did not; the 330,080-byte
raw log hash matched exactly. The fresh Freehand SDK run passed 8/8 scripted
shell results, and the installed-binary parity suite passed 63/63 with four
recovery-notice tests. The previous binary was preserved for rollback. No model
was called and no running Pi process was restarted. New Pi sessions load the
updated binary.
