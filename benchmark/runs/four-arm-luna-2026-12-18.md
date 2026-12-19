# Four-arm Luna comparison, 2026-12-18

GPT-6 Luna, low effort, three matched coding tasks, one fresh run per arm.
All 12 runs completed and passed the task validators and file-scope checks.
Elapsed time includes CLI startup and exit. Input includes cached input where
reported by the harness. Provider accounting and prompts differ.

| Arm | Passes | Mean seconds | Input tokens | Tool calls |
| --- | ---: | ---: | ---: | ---: |
| Freehand default | 3/3 | 14.57 | 12,829 | 7 |
| Freehand with pibash backend | 3/3 | 10.81 | 13,711 | 8 |
| Freehand Bash | 3/3 | 11.64 | 12,815 | 7 |
| Pi local main | 3/3 | 20.60 | 50,497 | 21 |

| Task | Freehand | Freehand pibash | Freehand Bash | Pi main |
| --- | ---: | ---: | ---: | ---: |
| bugfix/t1 | 16.31 s | 10.16 s | 8.66 s | 21.93 s |
| feature/t1 | 9.40 s | 10.17 s | 10.28 s | 14.41 s |
| refactor/t1 | 18.00 s | 12.10 s | 15.99 s | 25.46 s |

Freehand's default already uses Bash. The explicit Bash arm repeats the same
configuration as a variability control. The benchmark-only Python adapter
replaces Freehand's Bash backend with the current wrapper's native pibash
binary while retaining the Freehand tool schema. All eight native invocations
were verified by adapter receipts. Pi used a separately built snapshot of
local `main` at `3ca7976`, with its branch settings and extensions.

The pibash adapter was fastest on average in this small sample. The difference
from explicit Bash was 0.83 seconds per task and is not established as a
repeatable gain. Pi main made more tool calls and used more input in these
runs. Further interleaved repetitions are needed before changing defaults.

Runner and adapter are `benchmark/four-arm.mjs` and
`benchmark/freehand-pibash-bridge.py` (now `benchmark/lib/freehand-pibash-bridge.py`). Raw traces remain in the private
temporary run directory. The temporary authentication link was removed.
