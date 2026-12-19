# piedit — native edit pipeline

Historical reference: this tool is no longer shipped on Freehand. Its source and fixtures are available at revision `7983101`.

read → LF/BOM normalize → exact/fuzzy match → uniqueness/overlap validation →
apply → write → native diff/patch render.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/piedit-pipeline-dark.png" />
    <img src="../assets/diagrams/piedit-pipeline-light.png" alt="piedit pipeline" width="960" />
  </picture>
</p>

▶ Explore the interactive view: [piedit pipeline](https://htmlpreview.github.io/?https://github.com/nurmdrafi/pi-native/blob/main/docs/assets/diagrams/piedit-pipeline.html)

### Module map

| Module | Responsibility |
| --- | --- |
| `cli.rs` | arg parse into run/serve modes |
| `main.rs` | entry, request read, `ToolError` |
| `pipeline.rs` | LF/BOM normalize, fuzzy view, match/validate/apply, write |
| `diff.rs` | jsdiff port: line diff, unified patch, render details |
| `envelope.rs` | `Request`/`Edit` shapes, `ErrorKind`, envelope writers |
| `serve.rs` | daemon loop |
| `procgroup.rs` | self-isolation |

### Why the queue matters

Native dispatch holds Pi's shared `withFileMutationQueue` slot through a
valid result or worker termination, even when the caller cancels. One-shot
fallback is allowed only when the daemon request was provably unsent. After
possible execution without a valid result, reread the file before retrying.

### Matching pipeline

1. **Normalize** — `split_bom` separates a UTF-8 BOM; `detect_line_ending`
   records `\r\n` vs `\n`; `normalize_to_lf` gives one consistent view.
   `restore_line_endings` re-applies the original ending on write, so edit
   round-trips are byte-stable.
2. **Exact-first, fuzzy-second** — `fuzzyFindText` semantics: an exact `find` on
   the active base, else the normalized form. Only edits that fail the exact
   find cause fuzzy mode to engage for the whole call.
3. **Fuzzy normalization** (`normalize_for_fuzzy_match`) — NFKC, then per-line
   `trimEnd`, then a substitution table: smart quotes → ASCII quotes, all dash
   variants (`U+2010`–`U+2015`, `U+2212`) → `-`, special spaces (`U+00A0`,
   `U+2002`–`U+200A`, `U+202F`, `U+205F`, `U+3000`) → space. Pure-ASCII input
   short-circuits NFKC entirely (the identity below `U+0080`), and clean lines
   cross as a single `push_str`.
4. **`FuzzyView`** — the key optimization. JS recomputes
   `normalizeForFuzzyMatch(content)` per edit (pre-pass, replacement base, and
   every `countOccurrences`), so a multi-edit call normalizes the whole file
   once *per edit*. The function is deterministic and idempotent, so one lazily
   built view serves every call site at O(content) once instead of
   O(content × edits).
5. **Validation** — empty or missing `oldText`, duplicate matches, and
   overlapping ranges are rejected before any edit is applied.
   - **Repeated lines:** if the current read shows a repeated or generic line,
     include the shortest already-read neighbors that distinguish it. Preserve
     them in both edit strings. [Measured duplicate-insertion cases](../../benchmark/runs/edit-recovery-omp-2026-12-16.md#follow-up-a-concurrent-edit-inserts-an-identical-target).
   - **Duplicate:** read near the reported start lines (up to four fuzzy
     matches), add the smallest distinguishing context to `oldText`, and
     copy that context unchanged into `newText` so it is not deleted.
   - **Missing:** reread the suggested region, paying attention to the first
     differing file lines or the end-of-file note. If oldText extends past
     EOF, shrink it to the text that is actually present. Copy the current text into `oldText`; put
     the intended changes in `newText`. If the old block shifted, check the
     reported unchanged lines instead. If none can be verified, use `piread`
     with `hits` for a stable identifier from nearby code.
   - **Overlap:** reread the shared lines and merge the intended changes into
     one replacement, or shrink the anchors until they are disjoint. Every
     `oldText` in a retry still matches against the original file.
6. **Apply** — exact path replaces directly; fuzzy path uses
   `apply_replacements_preserving_unchanged_lines` so untouched lines keep their
   original bytes rather than being rewritten from the normalized view.
   A no-op result (base == new) is rejected rather than silently written.
7. **Render** — `diff.rs` is a jsdiff port (Myers-style `extract_common` /
   `add_to_path` / `build_values`) producing `generateDiffString` and
   `generateUnifiedPatch` output byte-identical to the TS helpers.
   `renderDiff: true` means the content pair never crosses the boundary — only
   the diff does, which is what keeps `piedit` bounded in context cost.
8. **Legacy envelope rung** — when `renderDiff` is absent (an older binary),
   the daemon returns the `{baseContent, newContent}` pair and the extension
   renders the diff itself: mixed-version compatibility after a partial
   upgrade.
9. **Diff internals** — the jsdiff port stores components in an arena
   (`Vec<Component>`) linked by indices instead of a pointer-linked list:
   `extract_common` walks diagonals extending common runs, `add_to_path`
   chains same-flag components, `build_values` reconstructs the token stream.
   `generate_unified_patch` groups changes into `Hunk`s with `@@` headers,
   and `firstChangedLine` rides `details` so the TUI can jump to the edit.

