> Historical snapshot. This records an earlier profile and is not current verification.

# superbash — native shell-output pipeline

Owns spawn + streaming + capping + truncation + spill + envelope. The built-in
bash tool (`dist/core/tools/bash.js`) stays the *oracle*; the extension owns env
injection and TUI rendering. It decodes daemon stdout incrementally as UTF-8
and submits a command once. If a reply is lost after possible submission,
check command effects before retrying. The standalone one-shot CLI remains
available; the extension never invokes it as a retry. See the [short-command latency comparison](../../benchmark/runs/superbash-local-check-2026-12-18.md) for raw shell timing, separate from whole-harness results.

### Current Freehand profile

Superbash handles file commands as well as other shell work. It runs the
original command once, then limits the model preview while retaining the
exit status and a recovery reference when possible. The Superbash-only
[search recovery replay](../../benchmark/superbash-search-recovery.mjs)
checks exact recovered matches and exit status. The committed
[TypeScript diagnostic fix](../../benchmark/runs/superbash-long-typescript-diagnostics-2026-12-19.md)
was verified offline; it is not an installation or a token-savings claim.

### Module map

| Module | Responsibility |
| --- | --- |
| `cli.rs` | hand-written arg parse → serve / one-shot `Request` modes |
| `main.rs` | entry; `execute` / `execute_observed` orchestrate run → accumulate → compress → render → envelope |
| `runner.rs` | shell resolution, detached spawn in own process group, pipe readers, reap thread, timeout kill tree |
| `accumulator.rs` | `Utf8Stream` decoder, bounded tail window, spill file, snapshots |
| `truncate.rs` | JS-parity byte/line primitives (`js_byte_length`, `split_lines`, `truncate_tail`) |
| `compress.rs` | command classification + copy-on-write compaction tiers |
| `render.rs` | display text + `structuredContent` shaping (`structured_limit`, `format_size`) |
| `envelope.rs` | `Success` / `Failure` envelope structs |
| `serve.rs` | daemon loop, per-id dispatch, `StreamObserver` |
| `procgroup.rs` | `setpgid(0,0)` self-isolation for `--serve` |

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="../assets/diagrams/superbash-pipeline-mobile.svg" />
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/superbash-pipeline-dark.png" />
    <img src="../assets/diagrams/superbash-pipeline-light.png" alt="superbash pipeline" width="960" />
  </picture>
</p>

▶ Explore the interactive view: [superbash pipeline](https://htmlpreview.github.io/?https://github.com/nurmdrafi/pi-native/blob/main/docs/assets/diagrams/superbash-pipeline.html)

### Execution

`runner.rs` spawns the shell via `std::process::Command` and reads both pipes
concurrently on separate threads (`drain_readers`), because a single-threaded
read deadlocks as soon as a child fills the pipe it is not being read from.

- **Shell resolution** (`resolve_shell`): `SUPERBASH_SHELL` override → `/bin/bash`
  → `bash` on `PATH` → `sh`. It deliberately ignores `$SHELL`: a zsh login shell
  must not change which shell tool commands run under, matching the built-in.
- **Process group of the child**: `process_group(0)` (unix) so a timeout can
  signal the whole tree.
- **Timeout kill** (`signal_group`): `kill -<SIG> -<pid>` to hit the group, with
  a fallback to the bare pid. This is precisely the call that could previously
  reach the daemon itself — hence [process-group isolation](../native-tools.md#process-group-isolation).
- **Reader grace period** (`READER_GRACE`, 30 ms): after the child exits,
  readers get a short window to drain buffered output so the tail is not lost.
- **`RunObserver`**: the daemon implements it to stream `started` (child pid, for
  cancellation) and throttled `partial` updates (`UPDATE_THROTTLE`, 100 ms,
  matching the built-in).
- **Concurrency model**: two reader threads (stdout, stderr) forward raw
  chunks over one `mpsc` channel in arrival order; a dedicated thread blocks
  in `wait()` and posts the exit status — this replaced a 2 ms `try_wait`
  poll that added dead time to sub-millisecond commands.
- **Cwd pre-check**: a missing working directory returns a `spawn_error`
  outcome without spawning, which the extension rethrows as the built-in's
  thrown error.
- **Teardown escalation**: on the deadline, `kill_tree` TERM-s the group plus
  individually-signalled escapees, waits up to 2 s for the reap, then
  `kill_tree_hard` repeats with KILL.
- **Escapee scan**: descendants that left the shell's process group
  (`setsid`/`setpgid` children) are found by one `/proc` pass (ppid + pgrp
  per pid; `comm` parsed after the last `)` because it may contain spaces and
  parentheses) **before** the group signal — once the shell dies they reparent
  to init and become unreachable by parent walk.

### Accumulation and spill

`OutputAccumulator` keeps the last 2000 lines / 50 KB in memory and spills the
full stream to a temp file (`superbash-<seed>.log`, private permissions) once it
grows past the cap:

- **`Utf8Stream`**: incremental UTF-8 decoding. Chunk boundaries fall inside
  multi-byte sequences, so it holds back incomplete trailing bytes and decodes
  only complete sequences — output is never mangled at a boundary.
- **`trim_tail`**: keeps the buffer bounded on two axes — a rolling byte
  window (`trim_tail_bytes`, cut on a UTF-8 boundary) and a line ring
  (`trim_tail_lines`, byte offsets of the last complete lines), so repeated
  `snapshot()` calls re-split only the display window, never the whole tail.
- **`into_full_text` / `cap_full_output`**: give the materialized arms (Test/Build and the exact bands) the
  *complete* stream in a single materialization (moving the raw buffer
  zero-copy when no spill exists, one spill-file read otherwise), and derive
  the ≤1 MiB `structuredContent` payload from that same buffer instead of
  re-reading — errors buried mid-stream survive, and the stream is never
  serialized twice.
- **`into_stream` / `compress_output_stream`** (2026-11 spill-streaming rework): Large generic spills can use budget-bounded head/tail scanners in 64 KiB chunks. Smaller spills and diagnostic-priority paths may materialize the stream; `Strategy::None` renders from the accumulator's own display snapshot (snapshot ≡ window_snapshot is parity-pinned). Measured: 100 MB `yes` peak 924.8 MB → 6.0 MB, RSS slope 18 B/line → flat; after the allocation-free-walker pass, 100 MB `yes` wall is 3033 ms vs the pre-rework 5387 ([record](../../benchmark/runs/pibash-rss-rework-2026-11-08.md)).
- **`snapshot`**: produces the oracle-shaped result plus an optional
  `fullOutputPath` reference.

### Large-output fixtures (Step 8)

`rust-tools/superbash/bench-large-output.mjs` pins this pipeline at
1/10/100 MB — three shapes per size (uniform lines, one giant line, stderr
mix) plus `yes | head -c` throughput, non-zero exit after 100 MB, and
SIGTERM death mid-stream. The daemon arm measures the model-visible
envelope, `child_bytes` (`truncation.totalBytes`), and `spill_bytes` (stat
of `fullOutputPath`); the oneshot arm measures peak RSS under
`/usr/bin/time` (`ru_maxrss`: KiB on Linux, bytes on macOS, normalized by
one helper). Assertions pin current behavior, not goals: `child_bytes`
byte-exact, `spill_bytes == child_bytes`, envelope ≤ 8192 B flat as output
grows — compression-classified streams render ≈2 KB, unclassified ones
(`yes | head -c`) fall to the parity-locked 2000-line tail window (4104 B
measured) — and per-class RSS caps record measured peaks: windowed/fold classes are O(budget) — flat ~6 MB above the 16 MiB materialize threshold, one bounded materialization (≤ ~13 MB) below it — at every size
since the 2026-11 spill-streaming rework, while the giant-single-line band stays ~bytes by
design (100 MB class measured 108 MB, capped at 224 MiB). Reports land in
`benchmark/runs/`; the 1 MB class also runs in the Node suite
(`tests/integration/superbash-large-output.test.mjs`). Wall time is recorded, never
asserted.

### Compression

A **shadow pre-pass** runs over the complete output before the legacy
tail/parity path, so the model-visible budget (40 lines / 2 KB) is enforced on
the whole stream. Stages: `strip_ansi_cow` → `dedup_lines` (both copy-on-write,
borrowing the stream untouched when no ESC byte / fold exists) → strategy over
one shared line split. The fold case rebuilds the text and re-splits — the rare
path.

`classify()` maps the command string to `Test | Build | Git | Search | Log |
Generic` by scanning shell-separated segments left to right and taking the first
recognized leading token (`rg foo && cargo test` → `Test`). `sudo` and
`VAR=value` prefixes are skipped.

`error_priority` (Test/Build and failed commands with diagnostics) keeps actionable lines — errors, warnings,
failures, panics, assertions, stack frames, file/line refs, final summary —
and fills remaining budget with surrounding context. `head_tail` splits 2/3 : 1/3,
head-heavy on success and tail-heavy on failure, because a failure's summary
sits at the end. A single line larger than the whole budget is cut head+tail on
a UTF-8 boundary.

Successful generic commands use head/tail previews. Failed generic commands
retain actionable diagnostics in materialized output. Large streamed spills
can still use head/tail previews, so middle diagnostics are not guaranteed.

Measured, one-shot CLI (`rust-tools/superbash/bench-seq50000.mjs`; `seq 50000`
≈ 290 KB / 50k lines; stage attribution via temporary in-process timers since
removed):

| stage | before | after |
| --- | --- | --- |
| `strip_ansi` | 394 µs | 27 µs (borrowed: no ESC byte) |
| `dedup` | 2.06 ms | 1.64 ms (shared split, borrow) |
| `head_tail` | 1.93 ms | 0.72 ms (shared split) |
| `compress_output` total | 9.6 ms | 2.5 ms |
| full-stream materializations | 2 | 1 |
| end-to-end p50 | 19.7 ms | 13.4 ms (−32%) |

The "before" column carries the three-pass `split_lines` and the per-line
`String` malloc in `dedup_repeats` that motivated the copy-on-write rework;
`strip_ansi`'s before/after is the borrowed-vs-owned difference. Wire bytes are
unchanged throughout — parity suites pin the envelope shape.

2026-11-09 addendum — the spill-streaming rework initially traded latency for flat RSS (seq 50000
p50 +4.4 ms, 32 MiB throughput −15 %, measured against the frozen pre-rework oracle). The
allocation-free walker plus the ≤ 16 MiB materialize hybrid recovered it: seq 50000 and the
≤ 10 MB classes sit at oracle parity, 100 MB `yes` wall is −42 % vs the pre-rework oracle, while
> 16 MiB windowed streams carry ~60-75 ns/line of streaming bookkeeping (+19-27 % wall at
100 MB) and declined bands (giant lines) a scan+materialize double read — the price of O(budget)
RSS, which stays flat (~6 MB at 100 MB). Wire bytes byte-equal modulo the volatile spill-path
and wall-time fields ([record](../../benchmark/runs/pibash-rss-rework-2026-11-08.md) §8). A
follow-up pass (same record, §8 tail) measured the dispatch arm at its structural floor — child
spawn dominates — keeping one micro-win: the Memory arm of `compress_output_stream` borrows
instead of cloning.
