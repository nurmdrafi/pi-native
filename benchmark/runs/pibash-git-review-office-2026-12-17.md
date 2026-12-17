# Focused Git review · Office Mac · 2026-12-17

For scope, use git diff --stat. For a focused question, open the relevant
patch with git diff -- PATH. Keep --cached on both commands when reviewing
staged work. A scope summary does not replace inspecting the complete diff
for a final review. Pi's shell guidance now explains the distinction without
rewriting commands or changing permissions.

    node benchmark/pibash-git-review.mjs

In the two-file fixture, the broad clipped patch used 1,717 preview bytes.
The scope summary used 156 bytes and the focused patch used 209, for 365
bytes across two calls. The benchmark validates a quoted filename and
different changes in the staged and working-tree versions of the same file.
These outputs answer a focused review question, not a complete repository
review. Bytes are measured from native previews, not billed tokens.
