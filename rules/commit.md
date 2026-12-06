# Commits

## Commit calls
- Gate-checked route (default): inline `git commit -m` is acceptable because the commit-message gate is a hard floor — it enforces the shape (no `#` anywhere, <=100 chars per line). On rejection, rewrite the message only; never resend it unchanged, never commit past the gate. A rejected compound command (add + commit in one call) never ran — the index is untouched, so re-stage together with the rewritten message.
- Message-file route (no gate active): write the message to a file and validate every line with:
  `awk 'length>100 || index($0,"#") {print "line " FNR ": " length " chars or contains #"; exit 1}' <msgfile>`
  then run `git add` and `git commit -F <msgfile>` in one shell call.

## Commit shape

Local, unpushed history is editable; published history is not. Rewrite only commits no remote has.

- Record the pre-rewrite SHA in the reply before touching anything. Recovery is `git reset --hard <sha>`; the reflog holds it only until gc.
- Regroup with `git reset <base>` (mixed): history moves, files stay, nothing is lost. `--soft` is only needed when the index state itself matters.
- Commit per scope by pathspec, one call each: `git commit` after staging one group. Partial staging (`add -p`) splits a hunk that usually belongs together and cannot be reviewed later.
- Message states why the group is one change, not what the diff shows. Squashing a revert pair leaves the subject describing the net effect, never the detour.

## Pushes
- Ask per push: an approval covers one push; every later commit needs its own yes.
- Before the first push of a session on a branch the CI reviewer watches (non-trivial range, no skip token in the head commit), offer once: "Run `/code-reviewer` pre-push check first?" The skill is user-invoked, so the model can only remind; a review from another session, or one followed by later edits, does not count.
- `[skip review]` / `[skip ci]` only when the user asks for them.
