# Native tools

Five Rust crates in `rust-tools/` register as their own first-class tools, so the TUI shows `piread` / `piedit` / `pibash` / `piwrite` / `pidx` instead of shadowing the built-ins (`pidx` only once a session turns it on, see the table). Parameters match the built-in tool verbatim; dispatch goes through a persistent `--serve` daemon (no per-call process spawn), falling back to a one-shot CLI spawn when the daemon transport fails — there is no third rung and no built-in fallback: a terminal failure is a thrown tool error plus one stderr line. To use a built-in instead, see [dispatch configuration](rust-tools-architecture.md#rung-0--registration-and-entry-conditions).

| Tool     | Replaces                       | Notes                                                             |
| -------- | ------------------------------ | ---------------------------------------------------------------- |
| `piread` | built-in `read`              | Pi handles image detection and attachments; Rust handles text       |
| `piedit` | built-in `edit`                | edit-kind in permission-gate, so Anchor Guard and coverage binding apply unchanged; native diff/patch render |
| `pibash` | built-in `bash`                | bash-kind in permission-gate, so the H1 cap, R10 re-run guard, and destructive analysis apply unchanged |
| `piwrite` | built-in `write`               | content piped as raw stdin bytes (never argv); parent dirs created; one-shot spawn per call |
| `pidx`   | Node session-log parser        | compact per-session extracts, incremental via a (size, mtime) cache; registered inactive until `/pidx on` (zero prompt tokens: schema 1,437 B plus its rule line; `/pidx off` withdraws it, `/pidx status` reports it, `--tools +pidx` or `"defaultTools": ["+pidx"]` starts it on, and a subagent whose `tools:` lists it gets it). Declaring the schema runs nothing; indexing happens only when the model calls `pidx` |
| `browser` | none (new surface) | TypeScript extension (`chrome-devtools-mcp/`), not a crate: registered inactive until `/browser on` (zero prompt tokens; active in subagent sessions); proxies one chrome-devtools-mcp call over the bridge; text head 40 lines / 2 KB, images written to `$TMPDIR`, viewed with `piread` |

`pidx` reports replace the ad-hoc session scripts: `--report usage` (model, turns, tokens, cache share, cost) and `--report lifecycle [--session ID]` (per-turn ledger plus `dupCall` / `resendAfterBlock` / `probeRepeat` / `proseOnly` waste detectors), with `--max N` and `--session ID` bounding the slice. A session modified in the last five minutes is excluded from discovery (`ACTIVE_SESSION_MS`), so an audit run mid-session covers only completed sessions: pass `--session <id>` for a specific older one, and never read a report as live coverage.

Built-in `bash` is blocked while `pibash` is registered (permission-gate "Pibash-first"), so shell work runs through the native pipeline — `pibash` runs the same schema and rules and falls back itself, so the block never strands the agent. Built-in `write` is blocked while `piwrite` is registered (permission-gate P3 `nativeWriteFirst`).

`piwrite` works in two modes: one-shot `piwrite --path P` reads the content as raw bytes from stdin, creates parent directories, and writes binary-safe; `piwrite --serve` frames each request as a `{"path","bytes"}` header line followed by exactly `bytes` raw body bytes. Both answer one envelope line — `{"ok":true,"path":…,"bytes":N}` on success, `{"ok":false,"error":…}` on failure. `PI_WRITE_BIN` overrides the binary path. Measured: 4 KB serve writes p50 0.136 ms vs the built-in's 0.283 ms (2.1x); 100 MB one-shot 904 vs 480 MB/s (1.88x); kernel-fed serve 1.0–1.2 GB/s. CLI contract and benchmark table: [`native/piwrite.md`](native/piwrite.md).

**Tool versions** (source of truth: each crate's `Cargo.toml`): `piread` 0.2.0 · `piedit` 0.2.1 · `pibash` 0.1.0 · `piwrite` 0.1.0 · `pidx` 0.1.0.

Native tools forward the context env keys the built-in tools inject — `PI_SESSION_ID`, `PI_SESSION_FILE`, `PI_PROVIDER`, `PI_MODEL`, `PI_REASONING_LEVEL` — so commands see the same `PI_*` context. `PI_CODING_AGENT_DIR` overrides the config directory, `PI_PIDX_MAX_INLINE` changes the inline extract cap (default 2000 chars), and `PI_READ_LINE_CAP` caps piread line width (default off; when set to a positive integer, lines over the cap are truncated to that many characters plus a `...[+N chars]` marker, leaving shorter lines and whitespace byte-identical). `PI_READ_COMPRESS` controls piread's head-tail compaction (**on by default**: a read larger than 40 lines / 2 KB is reduced to a head+tail window with an `[... omitted N chars / M lines ...]` marker, keeping the `[Showing lines A-B of C ...]` notice last; `details.compaction.omissions[]` carries each cut as `{startLine, endLine, chars, lines}` in absolute file lines — the coverage map the permission gate certifies gaps from; `0`/`false`/`off` restores byte-for-byte parity with the built-in `read`, which is what the parity suite and `piedit`'s exact matching depend on). `PI_READ_BIN` / `PI_EDIT_BIN` / `PI_BASH_BIN` / `PI_WRITE_BIN` / `PI_PIDX_BIN` override the corresponding native binary path (`bin/<tool>` by default); they exist for the parity suites, which point an extension at a throwaway binary to exercise the one-shot rung, plus non-standard installs — not needed in normal use.

Parity is pinned by `tests/parity/piread-parity.test.mjs`, `tests/parity/piedit-parity.test.mjs`, and `tests/parity/pibash-parity.test.mjs`, plus `tests/tools/audit/diff-fuzz.mjs` and `tests/integration/pibash-large-output.test.mjs` (1 MB spill/envelope/RSS regression). Measured speedups and full methodology live in [`benchmark/runs/`](../benchmark/runs) and [`CHANGELOG.md`](../CHANGELOG.md). Architecture deep-dive: [`docs/rust-tools-architecture.md`](rust-tools-architecture.md).

Performance measurements: `native-tools-performance.md`.

## Context shaping: what enters the model

The table below is a historical native-vs-built-in comparison, not the Phase 1 result. In the [Phase 1 adaptive replay](native-tools-performance.md#phase-1-broad-read-trial-2026-12-02), all 24 tasks passed, but the smaller broad-read profile missed its promotion criteria. It remains off unless `PI_READ_BROAD_TRIAL=1`; focused reads and explicit windows are unchanged.

Phase 2's whole-result text budget is a separate trial: `PI_FINAL_TOOL_BUDGET=1` makes the permission gate append notices (cadence, re-read, phase, loop) only when the complete result still fits the H1/H1b ceiling, bounds fallback shell and read bodies before bookkeeping, and records the finalized read span in `details.finalRead` so clipped lines never certify. Native compaction reserves the footer and marker itself under the same switch. Unset restores the prior handlers; it does not enable the Phase 1 profile. The [Phase 2 matched replay](native-tools-performance.md#phase-2-whole-result-budget-trial-2026-12-04) (2026-12-04) removed every overrun with no attributable wrong edit, false certification or stranded continuation, but median paired total input rose 8.3%, so it also stays off by default. Resume hydration honors compaction omissions in both modes since that run.

| Case | native bytes | built-in bytes | Δ |
| --- | ---: | ---: | ---: |
| `read ~100ln` | 1,898 | 4,435 | **−57.2%** |
| `read ~300ln` | 1,675 | 12,343 | **−86.4%** |
| `read ~1000ln` | 1,945 | 41,275 | **−95.3%** |
| `read ~1922ln` | 2,040 | 51,188 | **−96.0%** |
| `bash 1300 lines` | 171 | 5,393 | **−96.8%** |
| `bash 10k lines` | 173 | 10,129 | **−98.3%** |
| `bash failing test-like` | 807 | 42,144 | **−98.1%** |
| `bash interleaved warnings` | 258 | 2,584 | **−90.0%** |
| **all cases (TOTAL)** | **15,569** | **273,312** | **−94.3%** |

Reads and shell output converge on roughly the same ~2 KB ceiling regardless of source size — cost stops scaling with the file instead of growing linearly.

**How each tool shapes:**

| Tool | Strategy | Notes |
| --- | --- | --- |
| `pibash` | head-tail / error-priority | command-aware (`Test`/`Build`/`Git`/`Search`/`Log`/`Generic`); failures keep a 2/3 tail, successes a 2/3 head; full output spilled to a temp file |
| `piread` | head-tail | 2/3 head : 1/3 tail; the `[Showing lines A-B of C …]` continuation notice is always kept last, so the reader still learns the file continues |
| `piedit` | none (bounded by design) | returns a status line + diff; `renderDiff` keeps the content pair out of the boundary entirely |
| `pidx` | pointer only | extracts written to a file and rewritten only when the cache changes; only a compact pointer line enters context, hard-capped at `PI_PIDX_MAX_INLINE` (default 2000 chars) |

Every approach considered (external prior art included), its measured output, and why head-tail + line-exact `omissions[]` won: [`research/piread-compaction-approaches.md`](../research/piread-compaction-approaches.md).
