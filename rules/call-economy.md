# Tool and context cost

- Check what the conversation already answers. Batch independent lookups; scope results to the missing fact. Read only the needed region and reuse it unless the file changed. For repeated short follow-ups, use existing evidence and skip calls unless a fact may have changed.
- Follow a tool block's stated remedy. Do not retry an identical blocked or failed call. After two non-block failures, change approach; after three probes for one fact, combine remaining checks or report it unresolved.
- For current/previous session cost use `node "$HOME/.pi/agent/scripts/session-cost.mjs" current` or `previous`. If resolution fails, ask for the log path and use `--file`. Use the index for broader comparisons, not to guess the current session.
- Use an existing repeatable browser or media check first. Use live Chrome when the user's session matters. For PDF text, screenshots and previews, see `docs/development.md`; keep originals on disk, check dimensions and counts locally, and inspect a small preview or crop only when needed.
- State an unchanged blocker once. A short reply does not prevent the next request from sending history; do not take a separate turn just to repeat a blocker.

## Compaction and handoff

- Offer `/compact` once at a phase boundary in a long session when old outputs no longer help. It costs a model request itself. Do not compact just to send a final reply or to compensate for oversized tool output you can bound at the source.
- Use `/compact [instructions]` to focus the summary on the current goal, decisions and authorization, changed paths, checks and results, blockers, and remaining work. Keep exact command or error details only if they are needed to resume.
- Use `/handoff <goal>` for a distinct next task in a fresh thread. It should transfer evidence and scope, not invent a new plan or expand authorization.
