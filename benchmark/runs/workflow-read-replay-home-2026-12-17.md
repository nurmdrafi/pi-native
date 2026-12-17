# Native read routing replay, 2026-12-17

Run from the repo: node benchmark/workflow-read-replay.mjs. The Home Mac run used the installed piread binary, synthetic files, and outbound networking denied. Exact required fixture lines were graded. Bytes are native reply text, excluding JSON envelopes; this is not a billed-token or live-model comparison.

| Task | Baseline bytes / reads | Alternative bytes / reads |
| --- | ---: | ---: |
| One symbol in a known file | Full: 4,650 / 1 | Literal hits: 1,370 / 1 |
| Known offset in the same file | Full: 4,650 / 1 | Five-line window: 292 / 1 |
| All lines in a small file | Full: 3,120 / 1 | Hits then full: 4,280 / 2 |
| Known late line in a large file | Broad first page then window: 8,333 / 2 | Window directly: 455 / 1 |

The 14-day session audit flagged 68 large unbounded reads in copied Linux logs and 5 on Home Mac. That heuristic does not identify avoidable reads or prove this replay represents their tasks. Apply the routing rule only when the requested evidence matches the fixture shape. No new tool or permission is required.
