# Native piedit reread hints: GPT Luna token A/B

Home Mac, December 18, 2026 (Dhaka). Runner at `6c51305`, GPT Luna medium. Two synthetic stale-anchor repairs, one run per arm and task, alternating arm order. The harness first attempted the same stale edit with the installed piedit and verified that it made no changes. Both arms then received the same task and access to the registered piread and piedit wrappers. The generic arm saw the same native diagnostic with only the precise reread detail removed. It could still use bounded reads or literal hits. The hint arm saw the current installed diagnostic. This is a Pi SDK benchmark, not a run of the full Pi interactive shell or its permission extensions.

| Fixture | Generic tokens | Hint tokens | Generic requests | Hint requests | Exact final file |
| --- | ---: | ---: | ---: | ---: | --- |
| Near top | 3,197 | 1,768 | 3 | 3 | Both correct |
| Deep | 2,172 | 2,525 | 3 | 4 | Both correct |
| **Total** | **5,369** | **4,293** | **6** | **7** | **2/2 each** |

The installed hint saved **1,076 tokens (20.0%)** across the two jointly successful repairs. Near the top it saved 44.7%; deep in the file it cost 16.3% more. The deep hint run read again after the successful edit; the generic run did not. The deep hint arm returned fewer tool-evidence bytes despite using more tokens (474 vs. 1,132), so the byte count alone would have missed that regression. The rejected edit was pre-executed in both arms; its diagnostic was included in model input, but there was no paid turn generating that first edit. All 13 provider requests reported usage.

Keep the existing precise hint. Do not turn this two-fixture result into a general savings estimate. Next: inspect how often successful native edit results are followed by a redundant same-file reread and whether those rereads actually catch a mistake before adding any guidance or changing verification behavior.
