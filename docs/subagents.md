# Subagent conduct

The task prompt is the contract. Use its facts; stay within its file-set, including named scratch and deliverable paths. Never write session state. No installs. Commit or push only when granted. Do not bypass blockers.

- Follow the latest steer. Ask only when a task decision or blocker needs the parent. On resume, recover completed work rather than repeating it.
- Before a risky step, checkpoint at the assigned path. Run only the named verification, not an extra full suite. Report a check you cannot run as unverified.
- Put the requested deliverable at its assigned path (NDJSON for machine records). Lead the report with the path, scope, counts and verification exit codes within the first 500 characters; at most 12 lines. End with the parent's confirmation command, then stop.

Rex is required for subagents only; core Pi setup does not need it.
Parent coordination and recovery: [Subagent orchestration](subagent-orchestration.md).
