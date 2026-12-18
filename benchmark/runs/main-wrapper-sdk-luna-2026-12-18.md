# Main snapshot and wrapper, Luna low effort

One interleaved trial on bugfix/t1, feature/t1 and refactor/t1. Both arms
passed all three independent validators and file-scope checks.

| Arm | Mean | Input tokens | Cached input | Estimated USD | Tool calls | Shell calls containing test commands |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Main snapshot, SDK | 17.343 s | 55,219 | 44,734 | 0.00218434 | 20 | 3 |
| Current wrapper, CLI | 11.168 s | 15,926 | 9,532 | 0.00129222 | 7 | 3 |

The wrapper used 40.8% less estimated cost in this sample. The main snapshot
was run through Pi's SDK with the same existing sign-in because its isolated
CLI configuration lacked authentication. Its resource directory and settings
were used with the CLI's built-in extension factories. SDK startup and CLI
startup differ, so timing is not a pure harness comparison. Costs are estimates.
Both arms issued a recognizable test command on every task. The original
counter missed commands after newlines in the wrapper traces. Three tasks
provide limited evidence about broader quality or safety.

Reproduce with `BENCH_ARMS=pi-main-sdk,pi-wrapper` and
`BENCH_TASKS=bugfix/t1,feature/t1,refactor/t1` using `benchmark/four-arm.mjs`,
an existing scratch directory and the main snapshot's agent directory.
