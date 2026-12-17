# Office Mac subagent loop audit · 2026-12-17

Aggregate-only local session reports. No model calls, task text, or session identifiers were exported. Times are UTC+06:00; the rollout cutoff is the timestamp of the result-card fix (11:46:51). A recent session header is only a proxy for which code was loaded.

| Window | Session files | Files with worker calls | Dispatch attempts / exact repeats | Follow-up attempts / exact repeats | Logged suppressions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous 72 hours, through rollout cutoff | 69 | 2 | 32 / 0 | 251 / 128 | 0 |
| Fresh sessions, cutoff through 14:28:33 | 21 | 1 | 18 / 0 | 4 / 0 | 0 |

An exact repeat means the prior identical attempt was less than five minutes earlier, in the same session without an intervening user message. The four new follow-ups were acknowledged. No post-rollout repeat was observed, so this sample does not show the guard blocking a live repeat. Offline tests separately verify active and queued coalescing, preservation of distinct reviewers/models, and sending again on fresh user input.

Reproduce with the summaries documented in scripts/pi-usage-audit/README.md. Use the same definitions for both windows and review the worker-session count alongside raw attempts.
