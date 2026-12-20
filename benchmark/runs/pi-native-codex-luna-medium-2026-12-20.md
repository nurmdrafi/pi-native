# Live pi-native vs Codex, GPT-6-Luna Medium

Office Mac, pi-native baseline `ace113f`. Both arms used GPT-6-Luna
with Medium reasoning. Each arm received the same scoped prompt in a
fresh copy of each repository fixture. Codex used the desktop-bundled
app-server with isolated ephemeral turns, not a GUI chat with history.
Pi used the installed Pi SDK, pi-native's extension/configuration and
installed guidance package in a disposable profile, and Superbash.
No Pi core or production configuration changes were made.

Both arms passed all three independent fixture graders, including
protected-file checks. Codex counters are the final cumulative
`thread/tokenUsage/updated` totals per new thread; Pi counters sum assistant
message usage, including cache read and cache write in total input.
Uncached input means total input minus cache reads. Reasoning tokens
reported separately by Codex are already included in output.

| Task | Harness | Input | Cached input | Uncached input | Output | Total | Wall s |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| bugfix/t1 | codex-app-server | 45,398 | 29,798 | 15,600 | 253 | 45,651 | 15.57 |
| bugfix/t1 | pi-native | 5,936 | 3,882 | 2,054 | 353 | 6,289 | 11.32 |
| feature/t1 | codex-app-server | 44,302 | 29,068 | 15,234 | 279 | 44,581 | 13.62 |
| feature/t1 | pi-native | 6,501 | 4,024 | 2,477 | 663 | 7,164 | 16.31 |
| refactor/t1 | codex-app-server | 59,324 | 43,870 | 15,454 | 405 | 59,729 | 16.98 |
| refactor/t1 | pi-native | 12,389 | 9,091 | 3,298 | 849 | 13,238 | 26.75 |

Overall, pi-native used 82.2% fewer total tokens and 83.1% fewer
uncached input tokens, but 99.0% more output tokens. The three-run median
was 16.31s for pi-native vs 15.57s for Codex; this tiny sample does not
support a general speed claim. In the refactor pi-native took five tool
calls vs three, including a separate recovery read after a broad inspect
command was truncated. That is an output/latency follow-up, not a case
of higher total token use.

One trial per pair; small tasks and observed cache behavior only. These
numbers are provider-reported usage counters, not a bill or subscription
quota measurement. Discarded startup retries produced no model response
or usable usage record and are not counted as benchmark results.
[Sanitized receipt](pi-native-codex-luna-medium-2026-12-20.json)
