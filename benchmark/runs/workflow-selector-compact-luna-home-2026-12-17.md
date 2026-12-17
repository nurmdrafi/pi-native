# GPT Luna A/B: original vs compact workflow selector

December 17, 2026, home Mac. Runner and compact selector at `96e3a6d`. One GPT Luna (medium) run per prompt and arm; six identical synthetic tasks in alternating order, with the same recipe outputs and correctness checks. Serialized declarations were 631 and 462 bytes. Runtime gating and the list of available recipes did not change.

| Prompt | Original tokens | Compact tokens | Tokens saved |
| --- | ---: | ---: | ---: |
| Pending Git counts | 793 | 783 | 10 |
| Staged whitespace, first wording | 741 | 728 | 13 |
| Skill structure | 775 | 766 | 9 |
| Commit request with whitespace preflight | 739 | 737 | 2 |
| Staged whitespace, second wording | 720 | 704 | 16 |
| No matching workflow | 339 | 334 | 5 |
| **Total** | **4,107** | **4,052** | **55 (1.34%)** |

Both arms passed all six tasks and used 11 requests each (22 out of 36 authorized). The provider reported usage for every request, with no cached tokens. The five matching tasks each ran one recipe; neither selector loaded the catalog or called a tool for the unmatched request. The fixture remained unchanged. Neither arm committed or pushed.

Keep the compact selector. The observed end-to-end savings were modest, despite a 26.8% smaller declaration. This is one synthetic run, not a production estimate. The earlier [shell-alias comparison](workflow-selector-luna-ab-home-2026-12-17.md) measures a different change; do not add the two savings percentages. For the next comparison, use ordinary tools without a workflow as a separate baseline, with the same output and correctness requirements.
