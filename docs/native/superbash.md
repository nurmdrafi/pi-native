# superbash — native shell-output pipeline

Owns spawn + streaming + capping + truncation + spill + envelope. The built-in
bash tool (`dist/core/tools/bash.js`) stays the *oracle*; the extension owns env
injection and TUI rendering. It decodes daemon stdout incrementally as UTF-8
and submits a command once. If a reply is lost after possible submission,
check command effects before retrying. The standalone one-shot CLI remains
available; the extension never invokes it as a retry.

### Current Freehand profile

Superbash handles file commands as well as other shell work. It runs the
original command once, then limits the model preview while retaining the
exit status and a recovery reference when possible. The [search recovery check](../../benchmark/superbash-search-recovery.mjs)
checks exact recovered matches and exit status.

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

### Current execution flow

```mermaid
flowchart TD
  A["Superbash extension"] --> B["Rust worker: --serve"]
  B --> C["Shell process and output readers"]
  C --> D["Bounded preview and exit status"]
  C -. "large output" .-> E["Recovery reference"]
```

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
- **`into_stream` / `compress_output_stream`**: large generic spills use
  budget bounded head/tail scanning. Smaller spills and diagnostic paths may
  materialize the stream.
- **`snapshot`**: produces the oracle-shaped result plus an optional
  `fullOutputPath` reference.

### Large-output checks

The [integration test](../../tests/integration/superbash-large-output.test.mjs)
checks output and recovery behavior. The standalone
`rust-tools/superbash/bench-large-output.mjs` exercises larger streams,
including stderr, nonzero exits and termination. Timing is recorded rather
than asserted.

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

Historical timing and memory measurements are in the
[evidence index](../historical-evidence.md).
