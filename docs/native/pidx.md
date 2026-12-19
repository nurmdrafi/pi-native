# pidx — incremental session-log indexer

In Freehand, matching session-history requests can activate pidx for that turn. It is absent from the default tool list.

Parses `<sessions-dir>/<project>/<ISO-ts>_<uuid>.jsonl` transcripts into compact
per-session extracts consumed by session-audit's fast path.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/pidx-pipeline-dark.png" />
    <img src="../assets/diagrams/pidx-pipeline-light.png" alt="pidx pipeline" width="960" />
  </picture>
</p>

▶ Explore the interactive view: [pidx pipeline](https://htmlpreview.github.io/?https://github.com/nurmdrafi/pi-native/blob/main/docs/assets/diagrams/pidx-pipeline.html)

### Module map (single `main.rs`)

| Function group | Responsibility |
| --- | --- |
| CLI parse | `--sessions-dir` / `--state` / `--out` / `--max` / `--session` / `--force` / `--report usage\|lifecycle` |
| `discover` / `select_sessions` | scan `<project>/<file>.jsonl`; active-session (5 min) and live-window (10 min) handling |
| `extract_file` | one pass over a JSONL → the extract object |
| `param_hash` / `js_stringify` | JS-compatible param hashing so hashes match the Node parser |
| `gate_family` / `content_bytes` | tool-kind classification (9 families) and size estimation (images ≈ 4 KB) |
| `load_store` / `save_store` | the binary cache (`PIDXST02`) |
| `report_usage` / `report_lifecycle` | spend and lifecycle aggregates |

### Incremental contract

Files are keyed by `(size, mtime_ns)`. An unchanged file **replays its cached
extract bytes** without parsing or re-serializing the session JSONL. Parsing
work scales with changed sessions, but directory discovery still runs. When
\`--out\` names an existing file, pidx compares cached rows and newlines in
output order. It leaves a matching file untouched and repairs stale output
even if it has exactly the expected length. This adds a bounded-memory read
of the cached output on warm file-output runs.

A per-session extract is produced from the JSONL:
turns, tool calls (with parameter hashes), results, compactions, skill loads.

### Extract pass

`extract_file` walks the JSONL once, accumulating: turns deduped by
`responseId` with **last occurrence winning** (apiTurns parity; entries
without one never dedupe), tool calls and results deduped by call id,
compaction entries counted, skill loads counted per skill, and usage
aggregated over **every** assistant message carrying usage — before the rid
dedupe — because a session that retried or streamed twice paid for all of it
even though `turns` keeps one entry per response id.

### State store format

Deliberately explicit little-endian so macOS and Linux share one file format:

```
MAGIC "PIDXST02" | version u32 | header_len u32 | header JSON | data
                                                  ^ {key: Entry}
Entry = { size, mtime_ns, off, len }
```

`data` is the concatenated byte range of each pre-serialized extract; `Entry.off`
/ `len` point into it. Header and data live in **one file** so a single
`write → rename` is atomic — a crash leaves the old store intact, never a
half-updated one. An unknown magic or version silently degrades to a full
reparse rather than failing.

Default paths: state store `<agent-dir>/.cache/pidx-state.json` (override
`--state`). The CLI writes extracts to **stdout** unless `--out` gives a file;
the extension passes `--out <agent-dir>/.cache/pidx-extracts.jsonl`
(`extensions/pidx/index.ts:75-77`) so the repo is never touched.

### Parity notes

`tsMs`, `ACTIVE_SESSION_MS`, and `IMAGE_BYTES_ESTIMATE` are pinned to the Node
parser's behaviour by inline `PARITY:` comments. Individual unparseable files do
not fail the run — they yield an extract with zero turns, and the process still
exits 0.

### Context discipline

The JSONL listing is **never dumped inline**. Extracts are written to a file and
only a compact pointer line enters the model context, hard-capped at
`PI_PIDX_MAX_INLINE` (default 2000 chars). This is the tool that already solved
context cost — the model reads the shape of the corpus, then queries the file.

### Extension boundary

The extension (`extensions/pidx/index.ts`) is deliberately stricter than the
binary:

- **Fail closed on unknown params** — the accepted key list is a single
  source of truth checked at runtime (schema `additionalProperties` is
  advisory at this boundary); a malformed call must error, not silently
  degrade to indexing everything into context.
- **Path sandbox** — `out` / `state` / `sessionsDir` must resolve inside the
  agent state dir or the current repo root (permission-gate audit X2);
  anything else is refused rather than created.
- **`force` is two-step** — `true` alone is refused; `"confirm"` proceeds,
  so a re-index cannot happen by accident.
- **Pointer-line discipline** — extracts default to a file beside the cache;
  `stdout: true` opts into inline extracts hard-capped at
  `PI_PIDX_MAX_INLINE` (default 2000 chars). `execFile` runs with a 64 MiB
  `maxBuffer`; there is no daemon rung.
- The binary prints one **summary JSON on stderr** per run
  (`sessions` / `parsed` / `reused`), which the extension surfaces in
  `details`.


### Recent session workflow audit

Run `bin/pidx --report audit --max 100` to summarize a bounded set of recent
sessions. It reports token use, tool outcomes and output sizes, and recognized
permission-gate and recovery patterns without printing tool payloads. The
gate classifications are heuristic; an unclassified result is not proof that
no guidance fired. Treat event timings and output sizes separately from task
wall time and provider-billed tokens.
