# Local workflows without inference (Home Mac, 2026-12-17)

## What motivated the workflows

The existing aggregate-only session audit counted 45 Home Mac sessions in the seven-day window ending 2026-12-17 19:39 +06:00. Git diff accounted for 244 shell calls, 79 clipped results and 252,207 result bytes. This is workload evidence for a compact working-tree inventory, not a claim that the inventory replaces all 244 calls. The usage overview reuses the session audit's aggregate layer; the prompt check reuses the prompt/rule lint without updating its baseline.

## What was verified

- Installed Pi 1.10.0, real interactive terminal, isolated Home and seeded session, no model credentials, and outbound networking denied. Review summary, prompt check and usage overview all displayed successful results. The session gained three local report entries, no user or assistant messages, and zero provider calls/tokens.
- Reproduce on macOS with `python3 benchmark/workflow-no-model.py NODE PI_CLI` (replace both arguments with the Node executable and the installed Pi package's CLI JS file).
- A synthetic Git fixture with 250 untracked paths returned 8,250 bytes from full porcelain status versus 264 bytes for the summary-first view. The summary keeps the count but initially surfaces just five paths; remaining paths are available through paging. Those are output bytes, not tokens, and this is not a same-detail payload comparison.
- Global AGENTS.md shrank from 4,883 to 4,873 bytes. No new model-facing tool was registered.

## Limits

The zero-token result applies to direct local commands, not to asking the agent in chat. No matched live-model comparison was run. The session sample establishes demand; it does not establish how many of those earlier requests can be replaced, overall token savings, or billing impact.
