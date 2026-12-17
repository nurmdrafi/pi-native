# Context by anchor, not by line number

Use a known symbol or error to read a bounded context window. Avoid arithmetic
on line numbers that may have drifted, and do not retry a denied reader shape.

```bash
rg -n -F -m 3 -A 12 -- "handleExport" src/pages/List.tsx
rg -n -F -m 3 -B 3 -A 12 -- "columns" src/pages/List.tsx
```

For an opening window on a regular, non-hidden project file, use a standalone
`head -n 40 -- path`. When more context is necessary, use an explicitly
available reader within its approval scope. Before editing, verify the target
text is still current and check the resulting diff.
