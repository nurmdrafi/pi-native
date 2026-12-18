# Wrapper and Freehand pibash, scope audit

One interleaved Luna low-effort run on bugfix/t4, bugfix/t5 and feature/t3.
Both arms passed 3/3 validators and the literal shell-write scope check.

| Arm | Mean | Input tokens | Cached input | Estimated USD |
| --- | ---: | ---: | ---: | ---: |
| Pi wrapper | 18.232 s | 25,139 | 18,655 | 0.00150945 |
| Freehand pibash | 21.843 s | 26,908 | 16,154 | 0.00190500 |

Pi used 20.8% less estimated cost in this batch. Earlier repeated runs
favored Freehand on cost, so the advantage is not established. The literal
scope check cannot detect arbitrary script or subprocess writes. Claude Code
remains an offline comparison.
