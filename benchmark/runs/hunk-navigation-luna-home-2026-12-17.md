# GPT Luna A/B: optional hunk index vs ordinary diff navigation

December 17, 2026, Home Mac. Runner at `5dd2435`; GPT Luna medium. Three synthetic prompts per arm, with order alternated and grading on exact JSON and real evidence. Both arms could read the full patch or up to five staged lines; only one arm could also request the standalone hunk index. This was an installed Pi SDK benchmark, not an interactive CLI session.

| Task | Ordinary tokens | Index available tokens | Ordinary pass | Index available pass |
| --- | ---: | ---: | --- | --- |
| Locate and read a first-page change | 3,471 | 3,547 | Yes | Yes |
| Locate and read a later-page change | 4,643 | 4,719 | Yes | No |
| Read the complete small patch | 631 | 707 | Yes | Yes |
| Total provider-reported tokens | 8,745 | 8,973 | 3/3 | 2/3 |

The model chose the full patch in all six cases. It did not call the index or targeted read. The only jointly passing navigation case cost 76 more tokens (+2.2%) with the index available. This measures the extra tool definition and observed tool choice, not the end-to-end cost of the index path after selection. The whole-patch control correctly used the full patch in both arms. The benchmark does not retain answers, so the later-page failure cannot be attributed to a specific wording or reasoning error. There were 12 requests, all with usage reported and zero cached tokens. The fixture was unchanged.

Keep the script for explicit requests for changed line ranges or manual navigation. Do not promote it as an automatic token optimization. A deterministic offline path returned much less evidence, but none of that reduction translated into observed model behavior here. Next useful experiment: a script that returns matching changed lines and their coordinates in one call for an explicit symbol, against an equivalent ordinary scoped search. Use the complete patch whenever the review needs it.
