# Completed four-arm comparison

GPT-6 Luna low ran `bugfix/t4`, `t5` and `t6` once per arm. The interrupted
batch supplied the four completed `t4` runs. A second batch supplied `t5` and
`t6`. An earlier partial `t5` run was excluded. All 12 selected runs passed
their validators and literal file-scope checks.

| Arm | Passes | Input tokens | Estimated USD | Mean time | Tool calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| Freehand | 3/3 | 44,822 | 0.00285600 | 10.59 s | 12 |
| Freehand pibash | 3/3 | 19,740 | 0.00153400 | 11.08 s | 13 |
| Pi main SDK | 3/3 | 60,040 | 0.00201274 | 16.77 s | 20 |
| Pi wrapper | 3/3 | 22,158 | 0.00122360 | 9.97 s | 11 |

The wrapper used approximately 20% less estimated cost than Freehand pibash
in these three tasks. The SDK and CLI startup paths differ. Scope checks cover
literal evidence and do not prove general safety. Three tasks and one trial
per task cannot establish a general advantage.

The rebuilt release was installed at `bin/pibash` with authorization and its
SHA-256 matched the release artifact. The full Node suite passed 1,020 tests
with four skipped using an isolated HOME and explicit project tool paths.
Typecheck and `git diff --check` passed.
