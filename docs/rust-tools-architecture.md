# Rust Tools Architecture

Four native Rust tools replace the pi built-in TypeScript tools. Each is a
standalone binary in `rust-tools/` with a matching extension in
`extensions/`. Every tool follows the same shape:

- **Extension** (`extensions/<name>/index.ts`) — individual registration, a
  **two-rung dispatch** (`daemon → one-shot spawn` — Rust is the executor;
  a terminal failure is a tool error, never a silent built-in run), and the
  session-sensitive glue (env + `PI_*` injection, cancellation, TUI render).
- **Daemon** (`--serve`) — a persistent NDJSON-over-stdio process so the hot
  path avoids per-call spawn cost. One request per line, id-matched, lazy
  restart on death, `unref`'d while idle / `ref`'d in flight.
- **One-shot** — a single `bin/<name>` spawn per call, the fallback when the
  daemon transport fails.
- **Terminal failure** — thrown tool error plus exactly one stderr line
  (`<tool>: native unavailable (<reason>)`). There is no fallback for text;
  piread routes recognized images to Pi's read implementation for processing
  and attachments. Other binary/NUL content uses the native text route.

Parity is pinned against the built-in by a harness suite (`tests/*-parity.test.mjs`)
and the permission-gate treats each native tool as a wrapper on the equivalent
event (`read`/`edit`/`bash`).

**Companion docs:** [`native-tools.md`](native-tools.md) (measured speedups,
context-shaping tables, tool version pins), [portability rules](../rules/portability.md)
(OS constraints), [`rust-tools-optimization.md`](rust-tools-optimization.md) (the
safe path for changing one of these tools). Per-crate build logs live in
`rust-tools/*/README.md`.

---

## Contents

- [Crate layout and dependencies](#crate-layout-and-dependencies)
- [Optimization workflow](rust-tools-optimization.md)
- [Generic dispatch ladder](#generic-dispatch-ladder)
- [Daemon protocol and lifecycle](#daemon-protocol-and-lifecycle)
- [Process-group isolation](#process-group-isolation)
- [Context shaping (compression)](#context-shaping-compression)
- [Envelope serialization](#envelope-serialization)
- [pibash — native shell-output pipeline](native/pibash.md)
- [piread — native read pipeline](native/piread.md)
- [piedit — native edit pipeline](native/piedit.md)
- [pidx — incremental session-log indexer](native/pidx.md)
- [piwrite — native file-write pipeline](native/piwrite.md)
- [docheck — doc-consistency validator](native/docheck.md)
- [Shared techniques](#shared-techniques)
- [Glossary](#glossary)

---

## Crate layout and dependencies

A Cargo workspace (`rust-tools/Cargo.toml`, resolver 2) holds the binary
crates under one `Cargo.lock` and one `target/`:

| Crate | Binary | Dependency surface |
| --- | --- | --- |
| `piread` | `bin/piread` | `serde`, `serde_json` (`preserve_order`), `memchr` |
| `piedit` | `bin/piedit` | + `unicode-normalization` (NFKC); `tempfile` (dev) |
| `pibash` | `bin/pibash` | `serde`, `serde_json` (`preserve_order`); `tempfile` (dev) |
| `piwrite` | `bin/piwrite` | `serde`, `serde_json` (`preserve_order`) |
| `pidx` | `bin/pidx` | + `sha1`; `preserve_order`, `float_roundtrip` |
| `docheck` | `bin/docheck` | none — std only (all four families of the former `scripts/doc-check.mjs`, deleted after byte-parity) |
| `outline` | `bin/outline` | none — std only (definition index: one `start end kind name` row per symbol, so later reads aim one bounded window) |

Deliberately kept small: no `tokio`, no `clap`, no `regex`, no `libc`. Threads
are `std::thread`; argument parsing is hand-written; `setsid`/`setpgid` are
declared as raw `extern "C"` rather than pulling in the `libc` crate.

Workspace release profile:

```toml
[profile.release]
opt-level = 3
lto = "fat"          # cross-crate inlining; the crates are small enough to afford it
codegen-units = 1    # better optimization at the cost of compile parallelism
panic = "abort"      # no unwinding machinery; these are short-lived processes
strip = true         # binary size only
```

`serde_json`'s `preserve_order` feature (backed by an index map) is enabled
everywhere because envelopes are compared **byte-for-byte** against the
TypeScript oracle — field order must be stable and match the JS object literal
order, not alphabetical.

---

## Generic dispatch ladder

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/diagrams/tool-dispatch-ladder-dark.png" />
    <img src="assets/diagrams/tool-dispatch-ladder-light.png" alt="tool dispatch ladder" width="960" />
  </picture>
</p>

▶ Explore the interactive view: [tool dispatch ladder](https://htmlpreview.github.io/?https://github.com/nurmdrafi/pi-native/blob/main/docs/assets/diagrams/tool-dispatch-ladder.html)

The ladder is **fail-closed to Rust**: a daemon transport failure advances to
the one-shot rung, and a terminal failure is a thrown tool error — a missing
binary, a crashed daemon, or unparseable stdout surfaces to the model instead
of silently degrading to the TypeScript path. Each terminal failure writes
exactly one stderr line (`<tool>: native unavailable (<reason>)`) — one line
per event, not per rung (the violation-memory NDJSON store that also logged
these was removed in `177f3d4`; stderr is now the only failure signal).
Binaries are installed through `scripts/lib/install-native.sh`, which re-signs
them: a bare `cp` invalidates the adhoc signature and the kernel SIGKILLs the
copy, which is indistinguishable from a missing binary and shows up as
failure churn on stderr. Rung selection is recorded on `details.via` (`daemon` | `oneshot`),
which never enters model-visible content.

### Rung 0 — registration and entry conditions

All five tool extensions register a **distinct tool name** (`pibash`,
`piread`, `piedit`, `piwrite`, `pidx`) alongside the built-in rather than shadowing it. The
four built-in-parity tools copy the parameter schema verbatim from `createBashToolDefinition` /
`createReadToolDefinition` / `createEditToolDefinition` / `createWriteToolDefinition` so input normalization
and sampling behave identically; only name/label/description/promptGuidelines/
execute/renderCall are native; `pidx` defines its own schema. Registration is unconditional — there is no env
opt-out, because a native tool never falls back to a built-in executor:
`PI_BASH_BIN` / `PI_READ_BIN` / `PI_EDIT_BIN` / `PI_WRITE_BIN` / `PI_PIDX_BIN` override the
binary path for parity tests. Choosing a built-in instead is configuration: do
not load the extension, or set the gate's `nativeReadFirst` / `nativeBashFirst`
to `off`.

`announceNativeTool` (in each `extensions/<tool>/index.ts`) registers the tool
name with the subagents extension's registry
(`globalThis.__pi_interactive_subagents`), so an agent definition listing the
native name gets `-e <extension-path>` on its sandboxed spawn. Built-in names
resolve to no extension — an agent listing only `read`/`bash`/`edit` runs the
built-in implementations. A `__resetDaemonForTest` export kills the daemon so
suites can exercise the cold paths (missing binary, one-shot rung)
mid-process.

Entry conditions decided **before** the ladder runs:

| Tool | Pre-ladder routing |
| --- | --- |
| `pibash` | a bad `timeout` is validated first and thrown once — it must not spawn twice; an empty command is a usage error |
| `piread` | validates paging and `hits`; Pi sniffs file content and handles recognized images (rejecting `hits`), while other content goes to the native text pipeline |
| `piedit` | the whole ladder runs inside `withFileMutationQueue(absPath)`; a terminal failure throws from inside the queue — there is no built-in rung, so the sentinel is gone |
| `piwrite` | **one-shot only** — a write is one process lifetime of work, so no daemon rung; the content is piped as raw stdin bytes (never argv); terminal failures throw to the model |
| `pidx` | **no ladder** — one-shot `execFile` per call (indexing is infrequent; a daemon would never amortize); failures throw to the model |

### Request framing per tool

One JSON line per request; `id` is echoed verbatim (any JSON value), and the
client keeps a `nextId` counter plus a `pending` map keyed by id:

- `pibash`: `{id, command, cwd, timeout, env, stream}` — `env` is the **full
  child environment rebuilt per call** (see below); `stream: true` is set when
  an `AbortSignal` or `onUpdate` is present, enabling partial-output events.
- `piread`: `{id, path, offset, limit, hits, line_cap, cwd}` — `line_cap` caps one
  line's chars; absent = no cap (byte parity with the built-in); `hits` routes
  to the fused locate+read path and excludes `offset`/`limit`.
- `piedit`: `{id, path, edits, renderDiff}` — `renderDiff: true` asks the
  daemon to return the rendered `{diff, patch, firstChangedLine}` instead of
  the content pair.
- `piwrite`: no daemon rung — the extension spawns one-shot per call; its `--serve` transport (kept for the bench arms) frames each request as one `{"path","bytes"}` header line followed by exactly `bytes` **raw** body bytes, so bodies never pay the JSON tax of escaping and quoting. The serve loop best-effort grows its stdin pipe to 1 MiB (`F_SETPIPE_SZ`, raw `extern "C"` `fcntl` — no `libc` crate): the kernel's 64 KiB pipe default caps any feeder at one wakeup round trip per write.

Responses to unknown ids (late answers to aborted calls) are dropped
silently. An unparseable response line kills the daemon: every pending call
is rejected with `DaemonUnavailableError` and transparently retries on the
one-shot rung.

### Failure taxonomy

| Failure | Class | Effect |
| --- | --- | --- |
| daemon spawn error / `exit` / stdin closed / unparseable response line / write failure | `DaemonUnavailableError` | advance to the one-shot rung |
| one-shot spawn error, empty output, unparseable JSON | terminal | thrown tool error + the one stderr failure line |
| envelope `error.kind` = `spawn` or `timeout` (`pibash`) | parity rethrow | rethrown in the built-in's thrown-error shape — a missing cwd or a timeout is a caller-visible error and must not fall open to a second spawn |
| envelope `error.kind` = anything else (missing file, EISDIR, …) | tool-level | thrown with the native message (byte-identical to the built-in's where the binary mirrors it) |
| `binary: true` (`piread`) | informational | stays on the native rung: the flag marks a NUL in the first 8 KiB, and the bytes are returned as lossy text |
| caller abort | parity rethrow | the built-in's bare "Command aborted" / "Operation aborted" |
| malformed envelope (`piedit`) | terminal | thrown tool error + the one stderr failure line |

### Environment injection (`pibash`)

The daemon is long-lived but the environment is per-call: `buildEnv(ctx)`
rebuilds it for every request — copy `process.env`, drop the session-context
keys, set `PI_SESSION_ID` / `PI_SESSION_FILE` (from `ctx.sessionManager`),
`PI_PROVIDER` / `PI_MODEL` (from `ctx.model`), `PI_REASONING_LEVEL`, prepend
the agent `bin/` dir to `PATH` (case-insensitive `path` key), and default
`BASH_ENV` to the repo's `scripts/env.sh` when unset so an `nvm`-pinned node
resolves without per-command bootstrap. Sending env per request is what lets
one daemon serve a whole session without ever holding a stale environment.

### Live output and cancellation (`pibash`)

With `stream: true` the daemon emits `started` (the child pid) and throttled
partial snapshots (`UPDATE_THROTTLE`, 100 ms). A partial's
`truncation.content` is emptied on the wire — it is always a prefix of the
display text — and the extension restores it client-side (split at the first
`\n\n[`) so the rebuilt `details.truncation` stays byte-identical to the
built-in's. On abort the extension `SIGKILL`s the child's whole process group
(`process.kill(-pid)` — the runner spawns the child in its own group); a
response arriving after the abort still triggers the kill and settles as the
parity "Command aborted" error.

---

## Daemon protocol and lifecycle

All three daemons speak the same protocol: **newline-delimited JSON over stdio**.

Request (one line):

```jsonc
{ "id": 7, "path": "/abs/file", "offset": 5, "limit": 20, "cwd": "/abs/dir" }
```

Response (one line per request):

```jsonc
{ "id": 7, "ok": true, "content": "…", "truncation": null, "binary": false, "totalBytes": 12 }
{ "id": 7, "ok": false, "error": { "kind": "ENOENT", "message": "…" } }
```

`id` is echoed verbatim (any JSON value), so the client matches responses
without ordering assumptions. Requests are processed **serially in arrival
order** — the daemons are single-threaded over stdin, which removes a whole
class of ordering bugs at no measurable cost (indexing and file reads are not
the bottleneck; process spawn was).

### Rust side

`serve()` loops `stdin.lock().lines()`, which is streaming (not
block-buffered): a response is emitted as soon as a request line arrives, so
the client never waits for EOF. Malformed JSON still produces an error envelope
with the id echoed when it is recoverable; an unreadable stdin or an unwritable
stdout ends the loop (parent gone). Exit code is always 0 — per-request
failures are envelope errors, not process failures.

### Client side (the part that is easy to get wrong)

Node's child-process handles are refcounted against the event loop. The daemon
must not pin the host while idle, but a request in flight must keep the loop
alive or the await never settles. The rule enforced in the extensions:

| State | `proc` | `stdin` | `stdout` |
| --- | --- | --- | --- |
| idle | unref | unref | unref |
| request in flight | **ref** | ref | ref |

`refWhilePending()` refs all three; `maybeUnrefStreams()` must unref **all
three** when `pending` empties. Two real bugs came from getting this wrong:

- Ref'ing only `stdin`/`stdout` (not `proc`) let the loop drain mid-await → the
  host exits with an *unsettled top-level await* (exit 13).
- Unref'ing only `stdin`/`stdout` (not `proc`) after a settle left the process
  handle referenced → the host never exits at all.

Both are covered by `tests/integration/daemon-exit.test.mjs` and
`tests/integration/piread-daemon-settle.test.mjs`.

Other lifecycle rules:

- **Lazy start**: the daemon is spawned on first use, not at extension load.
- **Lazy restart**: a dead slot is cleared (`daemon = null`) and the next call
  starts a fresh one. `killDaemon` is idempotent (`state.dying`).
- **Stale-daemon invalidation**: daemons also die when their binary changed
  under them — `scripts/after-pull.sh` (step 5c) kills them after a rebuild,
  and self-heal kills them at `session_start` when the `bin/` generation
  (max mtime, `.cache/bins-generation`) differs from the last session
  (extensions/self-heal/bins.ts). The one-shot rung covers the gap. Manual
  equivalent: `npm run daemons:kill`.
- **Dying slots are refused**: a request entering a slot whose `dying` flag is
  set, or whose stdin is destroyed/ended, rejects immediately rather than
  writing into a pipe that will never answer.
- **Write-failure settles**: a write error is the *only* remaining failure
  signal once a pipe is destroyed, so the callback rejects unconditionally
  rather than gating on the pending entry still being present.
- **Process exit hook**: one `process.on("exit")` kills the live daemon.

---

## Process-group isolation

Every `--serve` daemon calls `setpgid(0, 0)` at startup
(`rust-tools/*/src/procgroup.rs`), putting it in a process group of its own.

Without this the daemon inherits the client's process group, and any group-wide
signal reaches it — `pibash`'s own `kill_tree` signals `-<pid>` on a command
timeout, and job-control or CI timeouts do the same. A daemon killed that way
drops in-flight requests and forces a reconnect.

**Why `setpgid` and not `setsid`:**

- `setsid()` fails with `EPERM` when the caller is already a process-group
  leader — which is exactly how Electron/Node spawn children. Working around it
  needs a fork-first dance, which a daemon that must report its own pid cannot
  do simply.
- `setsid()` also starts a new *session* and drops the controlling terminal;
  a stdio daemon does not use the terminal, so that is more disruption than the
  isolation requires.
- `setpgid(0, 0)` on self is always legal, and is the same call Rust's
  `CommandExt::process_group(0)` makes for child processes (the pattern
  `runner.rs` already uses for pibash's shell children).

`setpgid` is POSIX.1 — present in glibc, musl, and Apple libSystem — and is
declared as a raw `extern "C"` symbol, so no `libc` dependency is added. On
non-unix the call compiles to a no-op. Verified by
`tests/integration/daemon-process-group.test.mjs`.

---

## Context shaping (compression)

The permission-gate **H1 cap** limits what reaches the model to **40 lines /
2 KB**. Two tools shape their output to that same budget so the gate passes the
result through instead of re-cutting it. Compaction is what stops context cost
from scaling with file or command output size. Measured per-tool savings
(native vs built-in bytes entering the transcript) live in
[`native-tools.md`](native-tools.md#context-shaping-what-enters-the-model).

| Tool | Strategy | Notes |
| --- | --- | --- |
| `pibash` | head-tail / error-priority | command-aware; failures keep a 2/3 tail, successes a 2/3 head |
| `piread` | head-tail | 2/3 head : 1/3 tail; continuation notice kept last |
| `piedit` | none | returns a status line + diff — bounded by design |
| `pidx` | pointer only | extracts go to a file; only a pointer line enters context |

Shared rules:

- **Deterministic.** No clock, no run id, no hash iteration order. Same input →
  byte-identical output, so results are cacheable and diffable.
- **Idempotent.** A body already carrying the omission marker is never
  re-compacted (re-compaction would drop kept content and rewrite the count).
- **Explicit omission.** Every cut emits `[... omitted N chars / M lines ...]`
  with real counts — the same marker string in both tools, so one grep
  recognizes a compacted result from either. The same cut also rides the
  piread envelope as `details.compaction.omissions[]`
  (`{startLine, endLine, chars, lines}`, absolute file lines) so the
  permission gate certifies the gap without parsing model-visible text.
- **UTF-8 safe.** Every cut lands on a character boundary.
- **Lossless elsewhere.** Full output is spilled to a temp file (`pibash`), or
  re-readable with a wider window (`piread`); `truncation` metadata is never
  rewritten, so the gate still sees true line counts.
- **Reversible.** `PI_READ_COMPRESS=0|false|off` disables `piread` compaction,
  restoring byte parity with the built-in `read`.

Measured effect (model-visible bytes, `npm run bench:model-visible`): a
~1900-line read drops from 51,188 B to 2,040 B; a 10k-line shell output from
10,129 B to 173 B. Totals across the suite: 273,312 B → 15,569 B (−94.3%).

`pibash`'s pipeline applies four stages in order — `strip_ansi`, `dedup_repeats`,
then a strategy (`error_priority` for Test/Build commands, `head_tail`
otherwise), each skipped when the text already fits the budget. The stages are
copy-on-write over one shared line split: piped output is ANSI-free and
fold-free in the common case, so the stream is neither copied nor re-split per
pass (`strip_ansi_cow` borrows when no ESC byte exists; `dedup_lines` borrows
when nothing folds; `error_priority_lines` / `head_tail_lines` take the
pre-split `&[&str]`). The fold case rebuilds the text and re-splits through the
public wrappers — the rare path.

---

## Envelope serialization

Envelopes are compared byte-for-byte against the TypeScript oracle, so the
writers are hand-rolled rather than derived:

- **Fast string escaping.** A SWAR (SIMD-within-a-register) word scan tests 8
  bytes at a time for chars needing escape (`< 0x20`, `"`, `\`); clean spans
  are copied wholesale. After four consecutive dirty words it switches to
  byte-wise scanning, because escape-dense text makes the word tests cost more
  than they save. ~2.5× faster than `serde_json`'s writer with no regression on
  escape-heavy input, and pinned by a test that compares output against
  `serde_json` exhaustively over all single bytes and combinations.
- **Duplicate suppression.** `Truncation.content` is skipped when empty
  (`skip_serializing_if`): the full text already rides in `content[0].text`,
  so the extension reconstructs it. Halves the envelope for large truncated
  output without changing the rebuilt result.
- **Buffer reuse.** The daemon keeps one response `Vec<u8>` whose capacity
  ratchets to the largest response seen; each response is serialized in place,
  a newline appended, and emitted with a single `write_all` + `flush`.

---

## Shared techniques

| Technique | Where | Why |
| --- | --- | --- |
| Reused read buffer, no per-line allocation | `piread` (chunk scan + `memchr`), `pibash` (`read_until`) | one allocation per file, not per line |
| Saturation fast path | `piread` pipeline | once the head buffer is full, later selected lines are counted but never decoded — byte-identical, ~2x on a 5.7 MB read |
| Buffered reader with explicit capacity | `piread` (64 KiB) | amortizes syscalls on large files |
| `Cow<str>` for non-mutating normalization | `piedit` | ASCII fast path allocates nothing |
| Lazy shared view (`FuzzyView`) | `piedit` | removes O(edits × content) normalization |
| SWAR escape scan | `piread`, `piedit`, `pibash` envelopes | ~2.5× faster JSON escaping, no dense-text regression |
| One reused response buffer | all `serve.rs` | no per-response allocation |
| `skip_serializing_if` | envelopes | halves envelope size where a field duplicates the payload |
| Incremental UTF-8 decode | `pibash` accumulator | chunk boundaries never split a character |
| Copy-on-write stage pipeline | `pibash` compress | ANSI-free / fold-free output borrows the stream — no copy, no re-split |
| One shared line split | `pibash` compress | `error_priority_lines` / `head_tail_lines` take `&[&str]`; one `Vec`, not three |
| Line-ring compaction window | `pibash` accumulator | `snapshot()` re-splits only the display window, never the whole tail |
| Single-materialization envelope | `pibash` | `into_full_text` + `cap_full_output` read the stream once; `structuredContent` derives from the same buffer |
| Spill-to-file above a cap | `pibash` accumulator | bounded memory with lossless recovery |
| `(size, mtime_ns)` freshness key | `pidx` | O(changes) warm runs |
| Output reuse on a no-op warm run | `pidx` | the extract file is a pure function of the store, so an up-to-date file is never rewritten (15 MB per call removed) |
| Parallel independent probes | `docheck` | one `--help` spawn per (binary, flag) pair resolved across cores; indexed results keep findings byte-identical (3.0 → 1.9 s) |
| Byte-range + atomic rename store | `pidx` | crash-safe single-file cache |
| `setpgid(0, 0)` | all daemons | group-wide signals cannot reach the daemon |
| ref/unref refcounting | extensions | idle daemon costs nothing; in-flight request keeps the loop |
| Node-style error codes | `piread`, `piedit` | the built-in interpolates `ENOENT`/`EACCES` into messages |

---

## Glossary

| Term | Meaning |
| --- | --- |
| **Oracle** | The original TypeScript tool; the parity and byte-equality reference |
| **Rung** | One tier of the dispatch ladder (daemon / one-shot / built-in) |
| **Envelope** | The single JSON object a tool prints or emits per call |
| **Spill** | Full output written to a temp file once it exceeds the in-memory cap |
| **H1 cap** | permission-gate's model-visible limit: 40 lines / 2 KB |
| **Compaction** | Deterministic head-tail / error-priority reduction to the H1 budget |
| **Omission marker** | `[... omitted N chars / M lines ...]` — the explicit record of a cut |
| **Omissions list** | `details.compaction.omissions[]` — the same cut as structured absolute line ranges (piread only) |
| **Warm run** | `pidx` run where no session file changed; replays cached extracts |
| **Fail-open** | Any native failure advances to the next rung instead of erroring |
| **Oracle** | The stock built-in tool the native path must byte-match — parity source of truth, see [`native-tools.md`](native-tools.md) |
