# GPT Luna A/B: direct scripts vs structured workflow selection

December 17, 2026, home Mac. Runner at `0bb69e0`, GPT Luna medium. Both arms ran the same checked-in scripts with the same fixed arguments on six synthetic prompts. Direct exposed the existing shell-shaped interface with a list of allowed scripts; workflow exposed the compact structured selector only. Outputs matched after trimming line endings. Sessions were isolated and arm order alternated. This is not a full interactive Pi CLI run or a test of removing the operator command and registry.

| Prompt | Direct tokens | Workflow tokens | Direct pass | Workflow pass |
| --- | ---: | ---: | --- | --- |
| Pending Git counts | 717 | 767 | Yes | Yes |
| Staged whitespace, first wording | 686 | 707 | Yes | Yes |
| Skill structure | 680 | 744 | Yes | Yes |
| Commit request with staged whitespace preflight | 670 | 703 | Yes | Yes |
| Staged whitespace, second wording | 657 | 694 | No | Yes |
| No matching script | 291 | 323 | Yes | Yes |
| **Total** | **3,701** | **3,938** | **5/6** | **6/6** |

On the four workflow-applicable tasks both passed, direct used **2,753 vs. 2,921 tokens** (168 fewer, **5.8% less** than workflow). Across all six, direct used 237 fewer tokens (6.0% less) but had one fewer passing answer. Both reached the expected script in all five applicable cases and skipped tools in the no-match case. The direct arm's whitespace rephrase failed the final-answer grader after getting the correct script result; answer text was not retained, so this cannot distinguish an answer error from overly strict wording checks. Each arm used 11 requests, with usage reported for all 22 and no cached tokens. No command was rejected, and the fixture was unchanged.

Keep the scripts and the current low-overhead default. Do not remove the registry or terminal command based on this run: the direct path was cheaper, but has not demonstrated equal end-to-end quality, and this test did not measure terminal use or other registry responsibilities. Next, make staged check output state the scope and result explicitly, then test against more realistic multi-step tasks with deterministic grading.
