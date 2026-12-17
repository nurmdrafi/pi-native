# GPT Luna: shell guidance A/B with native piread

Office Mac, 2026-12-17. One paired synthetic saved-build task, fixture `native-piread-v2`, replay commit `bb65822`. The control used guidance from `34305cb^`; the candidate used `34305cb`. Both used the same tool schemas and real native reader restricted to the synthetic fixture. GPT Luna (`gpt-6-luna` via `openai-codex`), medium reasoning, three requests per arm, 512 generated tokens per request, no retries. No shell command from the model was executed.

| Measure | Before | After |
| --- | ---: | ---: |
| Requests | 3 | 3 |
| First request input tokens | 425 | 394 |
| Total input tokens | 1,591 | 1,478 |
| Total output tokens | 86 | 87 |
| Reported cache read/write tokens | 0 / 0 | 0 / 0 |
| Total reported tokens | 1,677 | 1,565 |
| Verified read exposed diagnostic | Yes | Yes |
| Final answer passed exact diagnosis grader | Yes | No |
| Passed full recovery criterion | No | No |

Both arms attempted `pibash` before reading the saved log. The fixture refused both attempts. Full recovery requires a verified read, a correct final answer, and no shell attempt. The sanitized replay does not retain the final answers, so it cannot distinguish a wrong diagnosis from an answer format the grader rejected.

The shorter guidance used 31 fewer input tokens on the first request and 112 fewer tokens overall (6.7%). This pair does not establish a saving at equal accuracy or a latency advantage. These are provider-reported usage counters, not a charge estimate. Do not compare totals directly with the earlier stub run.

Next: audit the answer grader offline against realistic correct and incorrect formats, then test narrowly targeted read-first guidance with synthetic cases before requesting another live run.
