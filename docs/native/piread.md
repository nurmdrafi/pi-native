# piread — native read pipeline

Historical reference: this tool is no longer shipped on Freehand. Its source and fixtures are available at revision `7983101`.

One invocation runs open → slice → render → truncate → binary-detect, printing
a single JSON envelope.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/piread-pipeline-dark.png" />
    <img src="../assets/diagrams/piread-pipeline-light.png" alt="piread pipeline" width="960" />
  </picture>
</p>

▶ Explore the interactive view: [piread pipeline](https://htmlpreview.github.io/?https://github.com/nurmdrafi/pi-native/blob/main/docs/assets/diagrams/piread-pipeline.html)

### Module map

| Module | Responsibility |
| --- | --- |
| `cli.rs` | arg parse into run/serve modes; count validation (`parse_count`) |
| `main.rs` | entry; `ToolError` kinds carrying Node-parity messages |
| `pipeline.rs` | `Segmenter` (with binary sniff), `HeadTruncator`, slicing, render, path resolve/normalize |
| `compress.rs` | head-tail compaction (`COMPRESS_MAX_LINES` 40 / `COMPRESS_MAX_BYTES` 2048) + the `PI_READ_COMPRESS` switch |
| `envelope.rs` | hand-rolled JSON writers incl. `write_success_with_id` |
| `serve.rs` | daemon loop; always exits 0 |
| `locate.rs` | fused locate+read (`--hits`): hit scan, window merge, marker/footer rendering |
| `procgroup.rs` | same `setpgid` self-isolation as `superbash` |

### Streaming parser

`Segmenter` wraps `BufReader::with_capacity(64 KiB)` and reads with
`read_until(b'\n')` into a reused buffer — one allocation per file, not per
line. It tracks `last_ended_newline` (initialised `true`) so an empty file
yields the single `[""]` segment the JS `split("\n")` semantics require, and
reports the trailing phantom segment exactly as the oracle does.

**Memory contract:** buffers at most `MAX_BYTES` (50 KB) of decoded output plus
the first line (needed for `firstLineExceedsLimit`). The rest of the file is
scanned — newline count and binary sniff — without buffering, so a 1 GiB read
costs O(cap). A NUL byte in the first 8 KiB marks the file binary and defers to
the built-in pipeline.

Byte accounting mirrors JS `Buffer.byteLength` on *decoded* text, and line
counting mirrors `splitLinesForCounting`, including the quirk that content
ending in a newline counts N lines rather than N+1.

### Compaction

`read_text` is a **pure, byte-exact** pipeline (the built-in's contract);
`read_text_compacted` — used by the CLI and `--serve` — applies the head-tail
pass. That split keeps the parity suite deterministic and avoids races on a
process-global env var (Rust tests run in parallel).

Two details that matter:

- The `[Showing lines A-B of C …]` continuation notice is **split off before
  slicing** and re-attached exactly once, last. It is the only place the reader
  learns the file continues; slicing it as body content made it appear twice.
- A single over-budget line is served by the head alone — a head+tail slice of
  one line is useless to a reader and could exceed the byte budget.

`details.truncation` is never rewritten, so permission-gate still derives read
coverage from metadata (`countTextLines` is only the fallback) and windows are
not under-certified.

### Fused locate+read (`--hits`)

`--path P --hits NEEDLE` replaces the two-call locate-then-read pattern with
one call: `locate.rs` streams the file recording match line numbers, merges
±12-line neighborhoods (`read.locate.context`), then streams again printing
`N:text` lines (the shape `rg -n` emits, so hit-line parsers stay reusable)
under the shared `read.window.lines`/`read.window.bytes` budget. Skipped
ranges become omission markers carrying absolute ranges; hits beyond the
budget become one footer pointer line (`read.locate.pointers`); a miss is a
one-line notice, not an error. The envelope gains a `locate` field
(`needle`, `hits`, `hitsTotal`, `windows`, `totalLines`), absent in default mode. Exclusive
with `--offset`/`--limit` (usage error). Spec:
`research/piread-fused-locate-read.md`; bench: `tests/tools/bench/locate-read/`
(current run: 0.18x the built-in read's bytes, 0.25x piread's paged
default — `results.txt` in that directory is the source of record).

### Serve and envelope

- The daemon answers each request into a reused buffer and flushes per
  response; a stdout write failure means the parent is gone and ends the
  loop. Exit code is always 0 — tool-level failures are `error` envelopes.
- The `Segmenter` sniffs an initial window for NUL bytes; a hit flags the
  file `binary` and the extension routes the call to the built-in `read`
  (the image pipeline needs the model context).
- `read_text_compacted` converts `compact()`'s window-relative cut lines to
  **absolute file lines** (`window_start = offset − 1`) before attaching
  `details.compaction.omissions` — only that call site knows where the
  requested window began.
- `open_error` reproduces Node's `fsPromises.access` messages byte for byte
  (ENOENT / EACCES / …) so failure shapes match the built-in without a
  round-trip.

