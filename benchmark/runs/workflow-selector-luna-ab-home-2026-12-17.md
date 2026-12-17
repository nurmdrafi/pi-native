# GPT Luna A/B: shell alias vs structured workflow selector

December 17, 2026, home Mac. Runner at `14051e7`; selector introduced in `f707d89`. Model `gpt-6-luna`, medium reasoning, one run per prompt and arm. The two arms used the same synthetic inputs, read-only recipe outputs, graders, and per-case request cap. Arm order alternated. The structured arm used the production tool definition and selection validator; this is not a full Pi session or unrestricted shell comparison. The real Pi permission-hook test was separate and offline.

| Prompt | Shell tokens | Structured tokens | Shell pass | Structured pass |
| --- | ---: | ---: | --- | --- |
| Pending Git counts | 1,356 | 793 | Yes | Yes |
| Staged whitespace, first wording | 642 | 738 | No | Yes |
| Skill structure | 1,321 | 772 | Yes | Yes |
| Commit request with whitespace preflight | 629 | 771 | Yes | Yes |
| Staged whitespace, second wording | 635 | 720 | No | Yes |
| No matching workflow | 279 | 339 | Yes | Yes |
| All prompts | 4,862 | 4,133 | 4/6 | 6/6 |
| Only the four jointly passing prompts | 3,585 | 2,675 | 4/4 | 4/4 |

**Result:** The structured arm used 910 fewer tokens (25.4%) on jointly successful prompts. Across all prompts, it used 729 fewer tokens (15.0%) and completed two additional tasks. Requests fell from 13 to 11 (24 total out of the 36 authorized). The provider reported usage for every request and no cached tokens. The fixture was unchanged. Neither arm committed or pushed; on the mixed request, a pass required reporting the whitespace result and stating that the commit did not happen.

The shell arm loaded the full catalog for two prompts, costing 701 tool-output bytes each; the structured arm used no catalog calls. Both shell failures were rejected by the fixture’s narrow alias/argument parser, so this does not prove that a general shell tool would fail. Conversely, the structured arm used 142 more tokens on commit preflight and 60 more on the no-match prompt. Keep the selector for now; test a smaller model-facing description and more varied prompts before claiming a general token win.
