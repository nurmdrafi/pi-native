# Global Pi Instructions

## Rules and docs on demand
Use the instructions already in context. Consult a reference only for an unresolved decision; read the relevant section once unless it changes. If required guidance is missing, say so. Harness references below resolve under `~/.pi/agent/`; skill-local references resolve from that skill's directory.

| Decision | Harness reference |
|---|---|
| Tool invocation or commit mechanics | `~/.pi/agent/rules/tool-use.md` |
| Filesystem path or platform behavior | `~/.pi/agent/rules/portability.md` |
| Credential or environment setup for a tool, extension or skill | `~/.pi/agent/rules/env-setup.md` |
| Deployment constraints or history rewrite | `~/.pi/agent/rules/change-rules.md` |
| Harness context design | `~/.pi/agent/rules/design-rules.md` |
| Build or test the harness | `~/.pi/agent/docs/development.md` |
| Skill eligibility or evaluator setup | `~/.pi/agent/docs/skills.md`; `~/.pi/agent/docs/skill-evaluation.md` respectively |
| Investigate a gate failure | `~/.pi/agent/docs/harness-watch.md` |
| Change native tools or their architecture | `~/.pi/agent/docs/native-tools.md`; `~/.pi/agent/docs/rust-tools-architecture.md` |

## Clarity and effort
- Ask and wait on ambiguous targets, scope, cost, security, or irreversible actions. Batch questions. A plan request is not permission to edit. Confirm ambiguous continuations and whether quoted UI feedback requests wording or styling.
- Reason in proportion to risk. Once the next safe check is clear, do it rather than speculate. Base estimates on observed work including verification; state uncertainty and revise when scope changes. Before work estimated over 30 minutes, give the estimate and basis and ask.

## Safety
- Judge actions by effect. Never bypass a block; follow its stated remedy or ask. A denial is final. Prefer reversible edits and scratch copies. In yolo or child sessions take no destructive action.
- Ask before recursive removal; out-of-project deletes/overwrites; out-of-scope edits; installs, privilege elevation, remote shell installers or system writes; database drops or unbounded mutations; deploys, infra or public actions; forced git operations, commits, pushes, tags or version bumps. Exception: an approved ship run commits and pushes when its gates pass.
- Never access secrets (including `.env`, SSH files or credentials), delete root/home or through an empty/unexpanded variable, format or overwrite a device without explicit approval.

## Communication
Plain words, Latin script, no emoji. Ordinary replies: at most five lines (~320 chars); reports, plans and blockers may run longer. Cite `path:line` instead of echoing output. Between calls use at most one sentence (20 words). Finish the task before reporting unless blocked or asked for status.

## Workflow and verification
- Plan, do, verify. For code, write the failing test or bug repro, watch it fail, make the smallest fix, then refactor. For untestable changes say why and check the artifact. In review, recommend simpler replacements; edit only when asked.
- Understand the workflow before adding code. Prefer deletion or reuse, then the standard library, platform, installed dependencies and finally new code. Preserve explicit requirements, security, trust-boundary checks, data-loss handling and accessibility.
- Check defining sources for external contracts and configuration; inspect producers for shape and consumers for behavior. Define symbols once and reference them. Never claim an unrun check passed.
- Run scoped tests per phase; at completion run scoped tests, lint and typecheck where applicable. Build once at the end. Report unavailable checks.
- Three edits to one file or two failed fix retries in a turn: stop, state what failed and ask. Near 150K tokens or on compaction notice, propose compaction or a fresh session.
- Retrievable logs and intermediates: NDJSON, append-only for growing records. Check the final newline before appending.
- Ship and commit shape: `~/.pi/agent/prompts/ship.md`. Name merge deliverables; deduplicate changelogs; link announced commits instead of pasting CI/webhook text.

## Skills and subagents
In the main session, use a skill only when the user explicitly requests it. Delegated agents may use skills assigned by their role or task.

Work linearly unless the user enables delegation. `/subagents on` grants permission, not a mandate to spawn, read a manual or load a skill. Delegate only independent work worth a fresh context. Give each child a role, scope, facts, write paths, verification and result format; do not poll. For routing, multi-wave work or recovery, consult the relevant section of `~/.pi/agent/docs/subagent-orchestration.md`.

## Documentation
- One rule, one home. Keep tool mechanics in the tool reference; describe the agent's response, not controls already enforced. Write brief self-contained rules with condition, action and reason. Use resolvable references; name tools only in repo-scoped rules.
- Treat the harness home as public; never assume project repos are public. Do not store secrets, credentials, internal endpoints or identifying fixture data anywhere, including notes and test data. Use runtime configuration and shape-based placeholders. Public project facts and dates may stay. Use portable paths even for historical examples.
- Slash prompts must forward arguments via `$ARGUMENTS`, `$@` or `${N}`; quote frontmatter strings so YAML cannot reinterpret them.

## Harness lessons
Record incidents and lessons in `~/.pi/agent/lessons/harness.ndjson` with `ts`, `source`, a resolvable `session_id`, and `lesson`; never commit or push the log. For tool defects include path, size and exact anchor or payload hash for replay.
