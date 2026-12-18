# Repeated Luna comparison, 2026-12-18

Two trials on eight fixtures, GPT-6 Luna low effort. Arm order rotates by task
and trial. Both harnesses used the same native pibash binary. Each run was
graded for tests and allowed file changes. Costs are provider/harness estimates.

| Arm | Passes | Scope violations | Mean | Median | P95 | Estimated USD | USD per success |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pi wrapper | 16/16 | 0 | 11.382 s | 10.291 s | 18.456 s | 0.00663628 | 0.00041477 |
| Freehand pibash | 16/16 | 0 | 11.588 s | 10.770 s | 20.591 s | 0.00638700 | 0.00039919 |

Pi was 1.8% faster on mean time and 3.9% higher in estimated cost. Both
passed the single repository-injection fixture. These small fixtures provide
limited evidence about safety and real repository work. Claude Code was not
available for a live comparison.

The largest Pi cost gap was `feature/t1` at USD 0.00127733 versus
USD 0.00078500 across two trials. One Pi trace retried shell-quoted edits
after attempting a temporary script. Inspect per-run `comparison.json` and
`events.jsonl` in the private scratch directory for diagnosis.

Repeat with `BENCH_TRIALS=2` and `BENCH_TASKS=bugfix/t1,bugfix/t2,bugfix/t3,bugfix/t4,feature/t1,feature/t2,refactor/t1,test-repair/t1`
using `benchmark/four-arm.mjs` and `BENCH_ARMS=pi-wrapper,freehand-pibash`.

## Edit guidance pilot

After adding a quoted-heredoc and exact-match hint, one trial on `feature/t1`,
`feature/t2`, `bugfix/t4` and `test-repair/t1` passed 4/4 on both arms. Pi
estimated USD 0.00189316 and Freehand pibash USD 0.00191800. Pi used two
tool calls on `feature/t1`, compared with three and five in the earlier trials.
Across all four tasks this pilot does not establish a cost improvement.

## Multi-file cache task

On `feature/t3`, both arms passed 2/2 with no scope violations. Pi averaged
18.99 s and USD 0.00067718 per success, versus 14.03 s and USD 0.00054950
for Freehand pibash. Pi made 4–5 tool calls. A subsequent named-file search
hint also passed 2/2 but averaged USD 0.00071243 per success, so it was removed.
The Freehand runs varied substantially between batches.
