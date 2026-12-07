---
description: "Commit scoped changes and push normally; stop on blockers"
argument-hint: "[paths, scope, or all changes now]"
---

# Commit and push

## Scope and checks

- This command covers a local commit and a normal push of that commit to the intended branch. It does not cover force, tags, deployment, or unrelated changes. Rewriting local, unpushed history is covered only when explicitly requested.
- If a gate blocks staging, committing, or pushing, follow only its stated remedy; otherwise stop and report. Do not reroute the action.
- Identify the scope from the user's request or reviewed session changes. Use existing evidence; inspect only the status, diff, or branch information needed to verify it. `all changes now` includes tracked and untracked changes after inspection, not ignored files or secrets. If scope or destination remains ambiguous, stop before staging.
- Preserve unrelated staged or unstaged changes. Stage only the requested paths and verify the staged diff. Commit each scope separately by pathspec; `add -p` splits a hunk that usually belongs together and cannot be reviewed later. If unrelated staged changes cannot be isolated safely, stop. For Pi-native staged path changes, run `git diff --cached --no-ext-diff --no-color | node scripts/check-portable-diff.mjs`.
- Reuse checks that have already passed for this revision. Run missing focused checks if authorized. This command does not authorize lint, typecheck, or build, including through local hooks. If a required check lacks authorization, stop and name it; do not skip hooks. For standalone checks, `node "$HOME/.pi/agent/scripts/run-check.mjs" <command> [args...]` can report a short result and failure-log path.

## Commit and push

- Format: `type(scope): imperative summary`, then `-` bullets for the material changes. Explain why the changes belong together. No `#` anywhere in the message; each line is at most 100 characters.
- With the commit-message gate active, inline `git commit -m` is fine. If it rejects a compound staging and commit call, correct the message and retry the intended group; the rejected call did not run. Without that gate, validate a message file with `awk 'length > 100 || index($0,"#") {print "invalid line " FNR; bad=1} END {exit bad}' <msgfile>` before `git commit -F <msgfile>`.
- Verify the outgoing commit range against the intended remote branch. Stop if the push would publish unrelated commits or the destination cannot be verified.
- After the commit succeeds, push only the intended branch: `GIT_TERMINAL_PROMPT=0 git push <remote> HEAD:refs/heads/<branch>`. If the push fails, do not force, rewrite, or publish to another branch.
- Report the short SHA, subject, and destination after success. On any other blocker, report the failed step, concise error with secrets redacted, and whether the commit or push happened.

## Pushes

- Before the first push of a session on a branch the CI reviewer watches (non-trivial range, no skip token in the head commit), offer once: "Run `/code-reviewer` pre-push check first?" The skill is user-invoked, so the model can only remind; a review from another session, or one followed by later edits, does not count.
- `[skip review]` / `[skip ci]` only when the user asks for them.
- If asked to wait for CI: one `gh run watch <id> --exit-status --interval 30` call under a timeout; never `sleep N; gh run view` polls.

## Local history rewrite (only when explicitly requested)

- Rewrite only commits no remote has. Record the pre-rewrite SHA in the reply before touching anything; recovery is `git reset --hard <sha>`, and the reflog holds it only until gc.
- Regroup with `git reset <base>` (mixed): history moves, files stay, nothing is lost. `--soft` only when the index state itself matters.
- Squashing a revert pair leaves the subject describing the net effect, never the detour.

Requested scope: $ARGUMENTS
