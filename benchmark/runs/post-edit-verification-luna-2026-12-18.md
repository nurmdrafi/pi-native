# Post-edit verification pilot

One interleaved Luna low-effort trial on three tasks. Both arms passed 3/3
validators and scope checks.

| Arm | Mean | Estimated USD | Shell calls containing test commands | Tool errors |
| --- | ---: | ---: | ---: | ---: |
| Current wrapper | 11.743 s | 0.00130645 | 3 | 0 |
| Post-edit reminder | 11.406 s | 0.00131028 | 4 | 1 |

The reminder appeared after likely shell edits. Both arms issued test commands on all three tasks.
Estimated cost was effectively unchanged in this small sample. The hook
remains benchmark-only because shell syntax cannot reliably establish that a
file changed, and the test behavior has not been replicated.
