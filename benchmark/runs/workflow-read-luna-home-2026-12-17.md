# GPT Luna read routing A/B, Home Mac, 2026-12-17

The approved test used openai-codex/gpt-6-luna at medium reasoning, one fixed synthetic evidence tool, fresh contexts, zero retries, and reversed the arm order on the second fixture. Prompt and tool schema were identical within each case. The dispatcher supplied the real installed piread output for a full read or a targeted hits read, selected deterministically before the model asked for evidence. It did not test whether Luna can infer the route by itself. No session logs or private project content were sent.

| Graded fixture | Full-read baseline | Task-aware route | Saved | Correct |
| --- | ---: | ---: | ---: | --- |
| Known symbol, file already identified | 1,167 tokens | 692 tokens | 475 (40.7%) | Both |
| Complete small file required | 939 tokens | 939 tokens | 0 | Both |
| Total for these two fixtures | 2,106 tokens | 1,631 tokens | 475 (22.6%) | 4/4 |

All arms used two requests and one native evidence result, for eight requests of twelve allowed. Tool text in the symbol case was 2,830 vs 907 bytes; the full-file control was byte-identical at 1,916 bytes. The provider reported zero cache reads and writes throughout. Token totals are provider-reported usage, not a billing claim. There is one run per arm per fixture, no claim about real sessions or latency, and no new permission or tool registration.

Reproduce the fixtures with network denied: node benchmark/cli-replay/workflow-read-luna.mjs --dry-run. The live mode requires separate approval for GPT Luna before rerunning.
