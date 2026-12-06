# Locating and editing source

- Resolve unknown paths with scoped `rg` for text or `fd` for files; use an installed equivalent if unavailable. Do not search vendor or generated trees unless they are the subject of the task. `rg` recurses by default; `-r` changes replacement text, not recursion.
- Use `piread` with literal hits or a small line window. Continue a partial read at its reported offset. Use symbol navigation or `outline --show` if installed and the task needs a complete definition.
- Build exact edit anchors from the current read. Reread the region if something may have written it or an anchor failed; do not resend a stale anchor. Combine disjoint replacements in one `piedit` call. Keep anchors small, unique and non-overlapping.
