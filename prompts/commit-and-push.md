---
description: "Commit scoped changes and push normally; stop on blockers"
argument-hint: "[paths, scope, or all changes now]"
---

# Commit and push

Request: $ARGUMENTS

## Preflight, then stage

- Start with the invoking instructions (scope, destination, and requested options) and already-reviewed session context. If the placeholder is literal, use the invoking message. Do not reload transcripts, delegate, or summarize context in a separate pass.
- Run `git status --porcelain=v1 --branch --untracked-files=normal` once to check branch, staged, unstaged, and untracked state. Reuse reviewed context for intent; inspect only targeted diff gaps and changed-since-review paths. Default to reviewed session changes; `all changes now` includes inspected tracked and untracked changes, not ignored files or secrets. Stop before staging if scope or destination is unclear.
- If there are no in-scope pending changes, do not create an empty commit. Continue to outgoing verification only if an existing outgoing range is in scope; if neither exists, report nothing to commit or push.
- Stage by pathspec; use `add -p` to split a hunk only if its changes don't belong together. Verify the full in-scope staged diff. If a whitespace check is required for this action, use `node "$HOME/.pi/agent/scripts/workflow.mjs" --agent check staged-whitespace`; it checks the full staged index, not unstaged files or only the requested paths, and does not replace review. Keep unrelated staged and unstaged changes out; stop if they can't be isolated safely. For Pi-native staged path changes, run `node scripts/workflow.mjs --agent check staged-portable`; if whitespace is also required, use `node scripts/workflow.mjs --agent check staged-preflight` instead of the two separate checks.
- Reuse checks passed on this revision. No lint, typecheck, or build, even via hooks, except checks required by the action once named in the reply. Stop for unauthorized, unnecessary checks; never skip hooks. For standalone checks, use `node "$HOME/.pi/agent/scripts/run-check.mjs" <command> [args...]` for a short result and failure-log path.

## Commit and push

- Message: `type(scope): imperative summary`, then `-` bullets explaining material changes and why they belong together. No `#`; max 100 characters per line. Do not add `Co-authored-by` trailers. Allow the repository's hook to add `Signed-off-by` when required; do not ask again after the user authorizes it.
- With the message gate active, `git commit -m` is fine. If the gate rejects a combined stage/commit call, fix the message and retry the group; nothing ran. Without the gate, validate with `awk 'length > 100 || index($0,"#") {print "invalid line " FNR; bad=1} END {exit bad}' <msgfile>` before `git commit -F <msgfile>`.
- Verify the outgoing range against the intended remote branch; stop if the destination is unverified or the range includes unrelated commits. Run `/code-reviewer` only when explicitly requested.
- Push only the verified branch: `GIT_TERMINAL_PROMPT=0 git push <remote> HEAD:refs/heads/<branch>`. No force, tags, deploy, or rewrite unless explicitly requested. On push failure, don't force, rewrite, or try another branch.
- Use `[skip review]` or `[skip ci]` only on request. If asked to wait for CI, run one `gh run watch <id> --exit-status --interval 30` under a timeout; don't poll with `sleep N; gh run view`.
- Report short SHA, subject, and destination on success. On a blocker, report the failed step, a short error with secrets redacted, and whether commit or push happened.

## Local rewrite (only on explicit request)

Never amend or otherwise rewrite without explicit approval for that action. Rewrite only commits absent from all remotes. First report the pre-rewrite SHA (recovery: `git reset --hard <sha>`; reflog retention lasts only until gc). Regroup with `git reset <base>` (mixed; keeps files); use `--soft` only if index state matters. For a squashed revert pair, describe the net effect, not the detour.
