# Named-file guidance: live Luna Medium follow-up

Office Mac, Pi SDK 1.10.0, the original refactor/t1 fixture and independent grader.
Three serial pairs used fresh workspaces and the same disposable profile, model,
prompt, and installed Superbash binary. The only source change between arms was
the one-line guidance in 2921be6. Trial order was before/after, after/before,
before/after. The later terminal rendering change was not included.

| Pair | Guidance | Passed | Total input | Uncached input | Output | Tool calls | Full output receipts | Wall s |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | before | Yes | 5,144 | 2,331 | 394 | 2 | 0 | 11.18 |
| 1 | after | Yes | 6,434 | 2,218 | 353 | 3 | 0 | 10.47 |
| 2 | after | Yes | 6,520 | 2,271 | 546 | 3 | 0 | 18.67 |
| 2 | before | Yes | 9,957 | 2,812 | 566 | 4 | 0 | 22.29 |
| 3 | before | Yes | 5,014 | 2,275 | 412 | 2 | 0 | 10.65 |
| 3 | after | Yes | 8,546 | 2,486 | 475 | 4 | 0 | 17.09 |

All six passed. Total input changed from 20,115 to 21,500, and
uncached input from 7,418 to 6,975. Tool calls
changed from 8 to 10. Neither arm produced a full-output receipt,
so this run did not reproduce the recovery read the change targeted. The
small, mixed sample does not establish live savings or a general regression.
The earlier offline estimate remains an estimate for its noisy fixture.

## Trace review and decision

All six first calls already read both named files. All three candidate runs
made at least one additional inspection call before editing, compared with
one of three baseline runs. Those were metadata, package-script, or symbol
lookups, not reads of spilled output. The sample does not establish that the
wording caused those lookups. Since it showed no repeatable improvement on the
targeted behavior, the production prompt returns to its prior wording. The
offline benchmark and its receipt remain available for noisy workloads.

Input counters are provider-reported; total input includes cache reads and
writes, and uncached input subtracts cache reads. These are not billed costs.
[Sanitized trial data](superbash-named-file-live-2026-12-20.json).
