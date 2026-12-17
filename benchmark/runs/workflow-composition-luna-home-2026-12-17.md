# GPT Luna A/B: composition of reusable scripts

December 17, 2026, home Mac. Runner at `2b7221c`, GPT Luna medium. Three synthetic tasks, two arms in alternating order: ordinary tools only, or the same ordinary tools plus the compact selector. Each compound task needed two independent pieces of evidence. The no-match task needed no tool.

| Task | Ordinary tokens | Selector available tokens | Result |
| --- | ---: | ---: | --- |
| Git counts and staged whitespace | 865 | 1,075 | Both gathered both results; neither passed the final-answer grader. |
| Skill manifest and staged whitespace | 770 | 976 | Both passed. Selector arm used one script and one ordinary command. |
| General question, no matching script | 290 | 389 | Both passed without tools. |
| **Total** | **1,925** | **2,440** | **2/3 strict passes per arm.** |

The selector was never used to compose both required scripts. The one jointly passing applicable task used 206 more tokens with the selector available (+26.8%). No match overhead was 99 tokens on one prompt, not an estimate for all chat. The benchmark did not retain final answer text, so it cannot distinguish a grader wording issue from an answer error in the counts task. Git state was unchanged. Each arm used five requests; all ten reported usage and none cached. No commit or push was possible.

Keep scripts available through the existing gated shell and terminal, but make the extra structured selector opt-in. This removes its declaration from normal tool loadouts; it does not prove token savings or routing accuracy for the new default. Do not add a separate router or force script selection. Expand coverage where a script replaces repeated data gathering, returns materially less evidence, or avoids repeat errors. Test selection and correctness separately from token savings.
