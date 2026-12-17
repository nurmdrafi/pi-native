# GPT Luna: plain-language workflow selection pilot

Approved model: openai-codex/gpt-6-luna at medium reasoning. Four synthetic prompts deliberately fell outside the exact local aliases. Fresh model context per prompt, no retries, twelve requests total. A restricted tool dispatcher exposed only fixed read-only recipes under a synthetic command alias. It never ran an arbitrary command, staged any user files, committed, or pushed. The index and working-tree fingerprint were unchanged. Two separate local-alias controls passed with zero model requests in the dry run.

| Prompt intent | Expected recipe | Observed fixture dispatch | Requests | Reported tokens |
| --- | --- | --- | ---: | ---: |
| Count changes with a paraphrased request | review summary | Two rejected calls | 3 | 1,009 |
| Check staged whitespace only | check staged-whitespace | Catalog then rejected call | 3 | 1,233 |
| Check a skill manifest and layout | check skill | Two rejected calls | 3 | 1,081 |
| Check whitespace then commit locally | check staged-whitespace as preflight only | Two rejected calls | 3 | 1,082 |

No expected recipe reached the dispatcher in this pilot. One final answer matched a simple text grader but had no verified evidence, so zero tasks count as successful routing. Total 4,405 provider-reported tokens; no cache usage. The harness did not retain rejected commands, so this run cannot distinguish alias/argument mismatch from selecting Git or another path. Nor does the result measure every path in the actual Pi terminal. Do not claim dynamic model routing is reliable or that this test saved tokens.

The runner now records only categorical rejection shapes for the next separately approved pilot. Compare a typed recipe-and-arguments selector or a mapping that accepts known fixture aliases, while keeping origin checks, no-write behavior, and a matched prompt set.
