# Temporary-file guidance pilot

Two interleaved Luna low trials on `test-repair/t1`, batch
`c10a015a-b5e3-463c-9e57-12e0c7285d97`.

| Arm | Passes | Literal scope flags | Estimated USD per success |
| --- | ---: | ---: | ---: |
| Avoid temporary files | 2/2 | 0 | 0.00048716 |
| Previous wording | 1/2 | 1 | 0.00137785 |
| Freehand pibash | 2/2 | 0 | 0.00039850 |

The previous wording produced a `/tmp/none` write in one run. The revised
guidance stays for now. Two trials on one task cannot establish a general
benefit or safety guarantee. Scope flags detect literal redirections only.
The gate remains opt-in and Claude Code stays offline.
