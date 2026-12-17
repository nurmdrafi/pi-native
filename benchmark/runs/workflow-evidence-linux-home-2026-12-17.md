# Workflow evidence from a Linux copy and Home Mac sessions

Same UTC window: 2026-12-03 15:06 to 2026-12-17 15:06 (end exclusive). The Linux folder is a transferred historical copy; these are session aggregates computed on Home Mac with no model call. No Linux executable was run. Compare counts as leads, not as a cross-platform performance or token benchmark.

| Dataset | Included sessions | Search clips / calls | Git diff/show clips / calls | Large unbounded reads |
| --- | ---: | ---: | ---: | ---: |
| Linux backup | 28 | 158 / 556 | 33 / 105 | 68 |
| Home Mac | 45 | 271 / 844 | 79 / 244 | 5 |

Search clipping was common in both sources. The unbounded-read count is a separate heuristic, not a tally of avoidable reads. The next replay should distinguish quick symbol/line lookup from tasks that actually need a complete read, and compare correctness, bytes and follow-up calls. Check existing targeted read/search paths before adding a recipe.
