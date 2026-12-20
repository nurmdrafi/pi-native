# GPT-6-Luna Medium: 25 matched coding fixtures

On the Office Mac, pi-native and the Codex desktop-bundled app-server
each passed all 25 coding fixtures: 14 bug fixes, 8 features, 2 refactors,
and 1 test repair. This pools the original three pairs with 22 new pairs
on the same runtime revision, with one measured attempt per fixture per arm.
Both received the same prompts and fresh workspaces. See the
[initial method and accounting](pi-native-codex-luna-medium-2026-12-20.md).

| Metric | pi-native | Codex app-server |
| --- | ---: | ---: |
| Passed | 25/25 | 25/25 |
| Total tokens | 206,307 | 1,682,913 |
| Uncached input | 63,034 | 177,812 |
| Output | 13,841 | 9,916 |
| Median task time | 16.31 s | 16.98 s |

pi-native used 87.7% fewer total tokens and 64.6% fewer uncached input
tokens, but produced 39.6% more output tokens. Its total was lower on
all 25 tasks. Cache reads dominate the total-token gap, so the
total-token headline is not a cost-savings claim. The observed median
time difference is small; no general speed win is established.

This is one matched local suite, not a comparison with every harness.
The counters are reported usage, not a bill or quota consumption.
No runtime changes or Pi core edits were made for the comparison.

[Sanitized per-task receipt](pi-native-codex-luna-medium-expanded-2026-12-20.json)
