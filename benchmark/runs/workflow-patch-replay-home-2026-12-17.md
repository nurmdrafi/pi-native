# Focused Git review: Home Mac offline replay, 2026-12-17

Run from the repository: node benchmark/workflow-patch-replay.mjs. The reported run denied outbound networking. It compares the actual workflow CLI with the same path-scoped Git diff in a temporary synthetic repository. A fixed grader checks exact required added lines; both routes satisfy every task after any indicated follow-up. A preview is not a correctness verdict.

| Task | Full diff: bytes / reads | Selected route: bytes / reads |
| --- | ---: | ---: |
| Small tracked patch, both changed lines | 490 / 1 | 490 / 1 |
| Large patch, first changed line only | 80,121 / 1 | 4,174 / 1 |
| Large patch, late evidence, preview then full | 80,121 / 1 | 84,295 / 2 |
| Large patch, complete scope known in advance | 80,121 / 1 | 80,121 / 1 |

The preview saved 94.8% of output bytes for the early-line task, but cost an extra read and 5.2% more bytes when the desired line lay beyond the cap. For a known complete scope, go directly to the complete diff. These are command output bytes and reads in synthetic tasks, not billed tokens, model behavior, or a result from real review sessions.
