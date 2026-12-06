# Call economy

Use these conventions when a registered tool's instructions leave a choice.

- Batch independent calls into one block; one search covers every target a question needs.
- Search where the target sits — the conversation first, files only for what context lacks; locate the file before probing its contents.
- A call needs a gap: no path → locate; no region → one `piread` window; no exact lines → read them.
- Continue a stopped read at its named offset, never a printed range.
- Don't widen: locate the next symbol; probe size first (line count, counting search) when unsure.
- A span already read this session stays cited, not re-read — a re-send re-pays its tokens. Spans are valid for the whole session; only a file changed on disk invalidates them — a duplicate-read block is that stat-match proof itself, not an obstacle.

## Session audits
- For the current or previous session's token cost, run `node "$HOME/.pi/agent/scripts/session-cost.mjs" current` or use `previous`. These resolve one exact log; never substitute the latest result from an index. If the intended log cannot be resolved, ask for its path and use `--file <path>`. Use the index for broader searches only.

## Browser checks
- Use a reusable Playwright test or script for repeatable browser checks. Run it locally and read the pass/fail summary; inspect traces or screenshots only when needed. Use the `browser` tool for one-off live debugging or checks that need the user's Chrome session.

## Media
- For PDF text and repeatable local HTML screenshots, use [the local media CLI](../docs/development.md#local-pdf-and-screenshot-workflows). Read only needed text ranges; keep project selectors in a reusable capture recipe.
- Prefer a local, deterministic CLI for capture, resize, and validation. Keep full-resolution originals on disk and link them in deliverables. Never attach a full-size original just to confirm capture or placement.
- Check format, dimensions, and image count locally. If human-like visual judgment is needed, inspect one small preview first. Run `~/.pi/agent/bin/pi-media-preview -o <new-preview.png> <image> ...` for one thumbnail or up to four images in one numbered sheet. See [setup and Windows usage](../docs/development.md#local-media-previews). Escalate with a cropped region only when the preview cannot answer the question. If the CLI dependency is missing, use an installed equivalent or report the limitation; do not install to make a routine preview.

## Short follow-ups and blockers
- Answer short follow-ups from the existing context. Do not restate the task, reload sources, or call tools unless the answer depends on a changed fact.
- For an unchanged blocker with no new evidence or permitted next action, answer in one sentence without tools or repeating remediation already offered. Repeated user turns still send context and may miss the cache; short replies alone do not cap input cost.
- If staying in a long session and earlier media or tool output is no longer needed, offer Pi's `/compact` once at a phase boundary. Preserve deliverable paths, decisions, blockers, and checks in the summary. Compaction costs one request itself; don't use it for a single last reply.

## Waiting on CI
- One `gh run watch <id> --exit-status --interval 30` call under a timeout; never `sleep N; gh run view` polls.

## Recovery
- Follow a tool block's corrective instruction; do not resend an unchanged call. The block names the offending shape (e.g. `cat`/`head`/`tail`/`sed -n` opening a file): change that shape — `piread` the file — never only its path or flags.
- After two non-block failures, change approach. After three probes of one fact, combine remaining checks or report it unresolved.

## Delegated calls
- Avoid invoking missing CLIs through `npx`, which may fetch packages.
