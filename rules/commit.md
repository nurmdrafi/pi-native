# Preparing commits

- Follow the owning repository's convention. In Pi, commit messages must contain no `#` and each line must be at most 100 characters. State why the changes belong together, not what the diff already shows.
- With the Pi gate active, inline `git commit -m` is fine. If the gate rejects a compound staging/commit call for the message, correct the message and retry the group; the rejected call never staged files. Without that gate, validate a message file with `awk 'length > 100 || index($0,"#") {print "invalid line " FNR; bad=1} END {exit bad}' <msgfile>` before `git commit -F <msgfile>`.
- Inspect the staged diff. Stage only the requested scope. Commit each scope separately; verify selected hunks if changes share a file.
- Before an authorized local history rewrite, record the original SHA and verify no affected commit is published. Stop if publication is uncertain. Choose an operation that preserves working files; do not rewrite shared history.
