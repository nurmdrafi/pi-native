# Exact-edit guidance pilot

Two interleaved Luna low trials on `test-repair/t1` and `feature/t3` compared
checked exact-text replacement guidance with the earlier heredoc wording.

| Arm | Passes | Scope flags | Tool errors | Estimated USD per pass | Mean time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Exact replacement | 4/4 | 0 | 1 | 0.00055818 | 13.844 s |
| Earlier wording | 4/4 | 0 | 5 | 0.00062144 | 15.708 s |

The new wording cost 10.2% less in this pilot. The task-level cost interval
spans zero, so the gain remains uncertain. Batch
`98f66242-becd-4fdf-8485-0268709cfe46`. No Freehand arm was included in this
isolated wording comparison.
