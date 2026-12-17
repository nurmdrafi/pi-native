# GPT Luna A/B: optional workflow vs ordinary tools

December 17, 2026, home Mac; runner at `3983865`, executed from `e0ae93f`. GPT Luna at medium reasoning. Both arms got the same fixed ordinary commands and six synthetic prompts. Only one arm also got the compact workflow selector. One pass per arm and prompt; arm order alternated. No real repository state or permissions were modified.

| Measure | Ordinary only | Ordinary + workflow |
| --- | ---: | ---: |
| Strict passes (correct answer and evidence, no rejected call) | 2/6 | 3/6 |
| Correct final answers, including recovery | 4/6 | 5/6 |
| Expected evidence reached, including recovery | 5/6 | 6/6 |
| Requests | 14 | 13 |
| Provider-reported tokens across all cases | 5,248 | 5,707 |
| No-workflow prompt, no tools called in either arm | 247 | 352 |

The selector was used three times. Across all cases, the workflow-enabled arm spent 459 more tokens (+8.7%) and achieved one more strict pass. The sole jointly passing pair was the general question, where neither used a tool. **There are no jointly passing recipe-applicable cases from which to calculate workflow token savings.** Twenty-seven requests ran out of the authorized 36; every request reported usage and none reported cached tokens.

The fixed-command adapter rejected four ordinary-tool commands in the ordinary-only arm and three in the workflow arm; all were compound command shapes. The fixture permits only the listed single commands. The tool help listed commands but did not explicitly require sending one per call without shell wrappers. This measures behavior against that fixture, not an unrestricted shell. Next, state the same command constraint explicitly for both arms, keep no-match costs separate, and use larger/repeated cases where the recipe consolidates work.
