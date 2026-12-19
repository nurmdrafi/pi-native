# pi-native v1 main vs. v2 Freehand Pi

## Matched live results

Two saved GPT-6-Luna low batches, with three different tasks each and one attempt per profile. Both profiles passed all six independent validators and the benchmark's literal file-scope checks.

| Metric | v1 main snapshot | Earlier v2 Freehand Pi wrapper | Change from v1 |
| --- | ---: | ---: | ---: |
| Tasks passed | 6/6 | 6/6 | Tie |
| Total input tokens, including cache reads | 115,259 | 38,084 | 67.0% fewer |
| Mean seconds per task | 17.06 | 10.57 | 38.0% lower |
| Tool calls | 40 | 18 | 55.0% fewer |
| Total estimated API-equivalent cost | $0.00419708 | $0.00251582 | 40.1% lower |

Sources: [bugfix/t1, feature/t1, refactor/t1](main-wrapper-sdk-luna-2026-12-18.md) and [bugfix/t4–t6](completed-four-arm-luna-2026-12-18.md). Totals sum the two reports; the mean weights each batch equally because both have three tasks.

The branch changelogs identify main at `3ca7976` as v1.83.0 and [Freehand as v2.0.0](../../CHANGELOG.md). The benchmark compared the v1 snapshot and an earlier v2-era wrapper, not two fresh tagged-release runs. Main used the Pi SDK because its isolated CLI lacked auth; the wrapper used the Pi CLI. The time gap includes launch-path differences. Costs are estimates, not bills. Six tasks do not establish general correctness or savings.

## What changed

| Area | v1 main | v2 Freehand Pi |
| --- | --- | --- |
| Default tools | Broader loadout in the tested main snapshot | Current profile exposes Superbash; other tools are deferred |
| Reuse | Existing repo guidance, skills, prompts, and scripts | Kept; no model-facing workflow selector |
| Shell | Compare the entire harness for the live results | On its own, Superbash was 0.04–0.11 ms slower than built-in Bash at median on the three short local commands; its value is controlled output and recovery |

See the [local shell comparison](superbash-local-check-2026-12-18.md) for raw shell timing and the [current profile guide](../../docs/freehand-experiment.md) for configuration. No new model run was performed for this summary.
