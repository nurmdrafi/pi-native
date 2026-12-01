# Call economy

Use these conventions when a registered tool's instructions leave a choice.

- Batch independent calls into one block; one search covers every target a question needs.
- Search where the target sits — the conversation first, files only for what context lacks; locate the file before probing its contents.
- A call needs a gap: no path → locate; no region → one `piread` window; no exact lines → read them.
- Continue a stopped read at its named offset, never a printed range.
- Don't widen: locate the next symbol; probe size first (line count, counting search) when unsure.
- A span already read this session stays cited, not re-read — a re-send re-pays its tokens. Spans are valid for the whole session; only a file changed on disk invalidates them — a duplicate-read block is that stat-match proof itself, not an obstacle.

## Recovery
- Follow a tool block's corrective instruction; do not resend an unchanged call.
- After two non-block failures, change approach. After three probes of one fact, combine remaining checks or report it unresolved.

## Delegated calls
- Avoid invoking missing CLIs through `npx`, which may fetch packages.
