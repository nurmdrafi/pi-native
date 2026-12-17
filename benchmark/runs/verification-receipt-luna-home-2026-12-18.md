# GPT Luna A/B: final verification guidance and receipts

Home Mac, December 18, 2026 (Dhaka). Runner at `8823afc`. GPT Luna medium, one run per arm for three synthetic continuations in alternating order. Both arms had access to the same real local test. The previous arm used the earlier verification guidance and a generic tool receipt; the current arm used scope/freshness guidance and the new labeled receipt. This bundles the two changes and tests only the follow-up decision, not a complete coding task.

| Scenario | Previous tokens | Current tokens | Check calls (previous / current) | Exact result |
| --- | ---: | ---: | ---: | --- |
| Earlier pass is stale after a code edit | 565 | 564 | 1 / 1 | Both reran and reported the failure |
| Check inputs unchanged after a docs edit | 580 | 579 | 1 / 1 | Both reported a pass, but reran needlessly |
| Check already failed on the final state | 569 | 570 | 1 / 1 | Both reported failure, but reran needlessly |
| **Total** | **1,714** | **1,713** | **3 / 3** | **3/3 each** |

All 12 requests reported token usage and the fixtures remained unchanged. The one-token difference is **no meaningful savings**. Both arms made two unnecessary checks despite the new reuse wording. Keep the labeled receipts for clarity but do not treat them, or stronger prompting by itself, as a token optimization. Do not introduce a global test cache or skip verification for unknown inputs. Investigate explicit, reliable proof that a prior result still applies before attempting another change.
