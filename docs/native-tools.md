# Native tools

[Freehand v2](freehand-experiment.md#what-loads) starts with Superbash. Matching
session-history requests can activate pidx; docheck is a standalone CLI.
The read, edit, write, and outline discussions below describe the earlier
native implementations and their benchmark history, not present tools in
the Freehand checkout. Use Git revision `7983101` to reproduce that setup.
The permission gate remains opt-in, and gate-dependent behavior below only
applies when it is enabled.

For on-demand image inspection, start Pi with
`-e ~/.pi/agent/extensions/media-viewer/index.ts`, then use `/media on`.
`/media off` removes the viewer from the active tools. The viewer accepts local
images and returns image content through Pi's existing image processor.

Five Rust crates in `rust-tools/` register as their own first-class tools, so the TUI shows `piread` / `piedit` / `superbash` / `piwrite` / `pidx` instead of shadowing the built-ins (`pidx` only once a session turns it on, see the table). The four core tools use the corresponding built-in schemas. Shell dispatches once to `--serve`; edit only falls back to one-shot if the daemon request was not sent; read retains its read-only dispatch ladder; write uses one-shot only. Shell and edit report an unknown outcome instead of replaying after possible execution. To use a built-in instead, see [dispatch configuration](#rung-0--registration-and-entry-conditions).

| Tool     | Replaces                       | Notes                                                             |
| -------- | ------------------------------ | ---------------------------------------------------------------- |
| `piread` | built-in `read`              | Pi handles image detection and attachments; Rust handles text       |
| `piedit` | built-in `edit`                | edit-kind in permission-gate, so Anchor Guard and coverage binding apply unchanged; native diff/patch render |
| `superbash` | built-in `bash`                | bash-kind in permission-gate, so the H1 cap, R10 re-run guard, and destructive analysis apply unchanged |
| `piwrite` | built-in `write`               | content piped as raw stdin bytes (never argv); parent dirs created; one-shot spawn per call |
| `pidx`   | Node session-log parser        | compact per-session extracts, incremental via a (size, mtime) cache; registered inactive until `/pidx on` (zero prompt tokens: schema 1,437 B plus its rule line; `/pidx off` withdraws it, `/pidx status` reports it, `--tools +pidx` or `"defaultTools": ["+pidx"]` starts it on, and a subagent whose `tools:` lists it gets it). Declaring the schema runs nothing; indexing happens only when the model calls `pidx` |
| `browser` | none (new surface) | TypeScript extension (`chrome-devtools-mcp/`), not a crate: registered inactive until `/browser on` (zero prompt tokens; active in subagent sessions); proxies one chrome-devtools-mcp call over the bridge; text head 40 lines / 2 KB, images written to `$TMPDIR`, viewed with `piread` |

`pidx` reports replace the ad-hoc session scripts: `--report usage` (model, turns, tokens, cache share, cost) and `--report lifecycle [--session ID]` (per-turn ledger plus `dupCall` / `resendAfterBlock` / `probeRepeat` / `proseOnly` waste detectors), with `--max N` and `--session ID` bounding the slice. A session modified in the last five minutes is excluded from discovery (`ACTIVE_SESSION_MS`), so an audit run mid-session covers only completed sessions: pass `--session <id>` for a specific older one, and never read a report as live coverage.

Built-in `bash` is blocked while `superbash` is registered (permission-gate "superbash-first"), so shell work runs through the native pipeline — `superbash` uses the same schema and rules and reports availability or uncertain execution failures explicitly. Built-in `write` is blocked while `piwrite` is registered (permission-gate P3 `nativeWriteFirst`).

`piwrite` works in two modes: one-shot `piwrite --path P` reads the content as raw bytes from stdin, creates parent directories, and writes binary-safe; `piwrite --serve` frames each request as a `{"path","bytes"}` header line followed by exactly `bytes` raw body bytes. Both answer one envelope line — `{"ok":true,"path":…,"bytes":N}` on success, `{"ok":false,"error":…}` on failure. `PI_WRITE_BIN` overrides the binary path. The extension uses only one-shot, under Pi's shared file mutation queue. Historical 4 KiB p50: stock 0.283 ms, raw CLI one-shot 6.262 ms, raw CLI serve 0.136 ms. The serve speedup is not an extension result. CLI contract and benchmark table: [`native/piwrite.md`](native/piwrite.md).

**Tool versions** (source of truth: each crate's `Cargo.toml`): `piread` 0.2.0 · `piedit` 0.2.1 · `superbash` 0.1.0 · `piwrite` 0.1.0 · `pidx` 0.1.0.

Native tools forward the context env keys the built-in tools inject — `PI_SESSION_ID`, `PI_SESSION_FILE`, `PI_PROVIDER`, `PI_MODEL`, `PI_REASONING_LEVEL` — so commands see the same `PI_*` context. `PI_CODING_AGENT_DIR` overrides the config directory, `PI_PIDX_MAX_INLINE` changes the inline extract cap (default 2000 chars), and `PI_READ_LINE_CAP` caps piread line width (default off; when set to a positive integer, lines over the cap are truncated to that many characters plus a `...[+N chars]` marker, leaving shorter lines and whitespace byte-identical). `PI_READ_COMPRESS` controls piread's head-tail compaction (**on by default**: oversized reads use a 100-line / 8,192-byte head+tail window with an `[... omitted N chars / M lines ...]` marker, keeping the `[Showing lines A-B of C ...]` notice last; `details.compaction.omissions[]` carries each cut as `{startLine, endLine, chars, lines}` in absolute file lines — the coverage map the permission gate certifies gaps from; `0`/`false`/`off` restores byte-for-byte parity with the built-in `read`, which is what the parity suite and `piedit`'s exact matching depend on). `PI_READ_BIN` / `PI_EDIT_BIN` / `SUPERBASH_BIN` / `PI_WRITE_BIN` / `PI_PIDX_BIN` override the corresponding native binary path (`bin/<tool>` by default); they support isolated parity fixtures and non-standard installs. `PI_READ_BROAD_TRIAL=1` separately enables a 40-line / 2,048-byte trial for broad reads without `hits` or an explicit `limit`; it is off by default.

Parity is pinned by `tests/parity/piread-parity.test.mjs`, `tests/parity/piedit-parity.test.mjs`, and `tests/parity/superbash-parity.test.mjs`, plus `tests/tools/audit/diff-fuzz.mjs` and `tests/integration/superbash-large-output.test.mjs` (1 MB spill/envelope/RSS regression). Measured speedups and full methodology live in [`benchmark/runs/`](../benchmark/runs) and [`CHANGELOG.md`](../CHANGELOG.md). Architecture deep-dive: [Rust Tools Architecture](#rust-tools-architecture) below.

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

This historical table is not the default read profile or a provider-token measurement. The gate's shell text cap (40 lines / 2,048 bytes) is distinct from native shell recovery/truncation and the default read window.

**How each tool shapes:**

| Tool | Strategy | Notes |
| --- | --- | --- |
| `superbash` | head-tail / error-priority | command-aware (`Test`/`Build`/`Git`/`Search`/`Log`/`Generic`); failures keep a 2/3 tail, successes a 2/3 head; full output spilled to a temp file |
| `piread` | head-tail | 2/3 head : 1/3 tail; the `[Showing lines A-B of C …]` continuation notice is always kept last, so the reader still learns the file continues |
| `piedit` | none (bounded by design) | returns a status line + diff; `renderDiff` keeps the content pair out of the boundary entirely |
| `pidx` | pointer only | extracts written to a file and rewritten only when the cache changes; only a compact pointer line enters context, hard-capped at `PI_PIDX_MAX_INLINE` (default 2000 chars) |

Every approach considered (external prior art included), its measured output, and why head-tail + line-exact `omissions[]` won: [`research/piread-compaction-approaches.md`](../research/piread-compaction-approaches.md).

---

## Rust Tools Architecture

Four native Rust tools replace the pi built-in TypeScript tools. Each is a
standalone binary in `rust-tools/` with a matching extension in
`extensions/`. Dispatch differs by tool:

- **Extension** (`extensions/<name>/index.ts`) — registration and session glue
  (env + `PI_*` injection, cancellation, TUI render).
- **Daemon** (`--serve`) — a persistent NDJSON-over-stdio process so the hot
  path avoids per-call spawn cost. One request per line, id-matched, lazy
  restart on death, `unref`'d while idle / `ref`'d in flight.
- **One-shot** — active for writes, read-only fallback for reads, and an edit
  fallback only on proven non-submission. `superbash` supports one-shot as a
  standalone CLI; the extension dispatches through the daemon only.
- **Terminal failure** — thrown tool error plus exactly one stderr line
  (`<tool>: native unavailable (<reason>)`). There is no fallback for text;
  piread routes recognized images to Pi's read implementation for processing
  and attachments. Other binary/NUL content uses the native text route.

Parity is pinned against the built-in by a harness suite (`tests/*-parity.test.mjs`)
and the permission-gate treats each native tool as a wrapper on the equivalent
event (`read`/`edit`/`bash`).

**Companion docs:** the [overview above](#native-tools) (measured speedups,
context-shaping tables, tool version pins), [portability rules](../rules/portability.md)
(OS constraints), and the [optimization workflow](#rust-tool-optimization-workflow) below
(the safe path for changing one of these tools). Tool-specific implementation
notes are linked in the contents below.

---

### Contents

- [Crate layout and dependencies](#crate-layout-and-dependencies)
- [Optimization workflow](#rust-tool-optimization-workflow)
- [Generic dispatch ladder](#generic-dispatch-ladder)
- [Daemon protocol and lifecycle](#daemon-protocol-and-lifecycle)
- [Process-group isolation](#process-group-isolation)
- [Context shaping (compression)](#context-shaping-compression)
- [Envelope serialization](#envelope-serialization)
- [superbash — native shell-output pipeline](native/superbash.md)
- [piread — native read pipeline](native/piread.md)
- [piedit — native edit pipeline](native/piedit.md)
- [pidx — incremental session-log indexer](native/pidx.md)
- [piwrite — native file-write pipeline](native/piwrite.md)
- [docheck — doc-consistency validator](native/docheck.md)
- [Shared techniques](#shared-techniques)
- [Glossary](#glossary)

---

### Crate layout and dependencies

A Cargo workspace (`rust-tools/Cargo.toml`, resolver 2) holds the binary
crates under one `Cargo.lock` and one `target/`:

| Crate | Binary | Dependency surface |
| --- | --- | --- |
| `piread` | `bin/piread` | `serde`, `serde_json` (`preserve_order`), `memchr` |
| `piedit` | `bin/piedit` | + `unicode-normalization` (NFKC); `tempfile` (dev) |
| `superbash` | `bin/superbash` | `serde`, `serde_json` (`preserve_order`); `tempfile` (dev) |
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

### Generic dispatch ladder

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/diagrams/tool-dispatch-ladder-dark.png" />
    <img src="assets/diagrams/tool-dispatch-ladder-light.png" alt="tool dispatch ladder" width="960" />
  </picture>
</p>

▶ Explore the interactive view: [tool dispatch ladder](https://htmlpreview.github.io/?https://github.com/nurmdrafi/pi-native/blob/main/docs/assets/diagrams/tool-dispatch-ladder.html)

A transport failure is not proof that a mutation did not run. `superbash` never
replays a command; `piedit` retries only a provably unsent daemon request.
After possible execution without a valid reply, verify effects (or reread
edited bytes) before retrying. No mutation silently falls back to TypeScript. Each terminal failure writes
exactly one stderr line (`<tool>: native unavailable (<reason>)`) — one line
per event, not per rung (the violation-memory NDJSON store that also logged
these was removed in `177f3d4`; stderr is now the only failure signal).
Binaries are installed through `scripts/lib/install-native.sh`, which re-signs
them: a bare `cp` invalidates the adhoc signature and the kernel SIGKILLs the
copy, which is indistinguishable from a missing binary and shows up as
failure churn on stderr. Rung selection is recorded on `details.via` (`daemon` | `oneshot`),
which never enters model-visible content.

#### Rung 0 — registration and entry conditions

All five tool extensions register a **distinct tool name** (`superbash`,
`piread`, `piedit`, `piwrite`, `pidx`) alongside the built-in rather than shadowing it. The
four built-in-parity tools copy the parameter schema verbatim from `createBashToolDefinition` /
`createReadToolDefinition` / `createEditToolDefinition` / `createWriteToolDefinition` so input normalization
and sampling behave identically; only name/label/description/promptGuidelines/
execute/renderCall are native; `pidx` defines its own schema. Registration is unconditional — there is no env
opt-out, because a native tool never falls back to a built-in executor:
`SUPERBASH_BIN` / `PI_READ_BIN` / `PI_EDIT_BIN` / `PI_WRITE_BIN` / `PI_PIDX_BIN` override the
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

To limit a whole `superbash` call, set its `timeout` argument in seconds.
Do not wrap the command in GNU `timeout`, which is not shipped with macOS.
The tool timeout covers the whole call, including any pipeline.

For an opt-in background command, set `waitMs` to a value from 0 to 30000.
If it is still running, superbash returns a session-local job ID. Call
`superbash` with `action: "status"` and `command` set to that ID to inspect
bounded progress or collect the result. An optional `waitMs` waits for
completion. Use `action: "cancel"` with the same ID to stop the process
group. The command's `timeout` remains in seconds and applies to its entire
execution. Jobs are limited to eight concurrent processes and are cancelled
on session shutdown. Handles are held in memory and do not survive a restart.

Entry conditions decided **before** the ladder runs:

| Tool | Pre-ladder routing |
| --- | --- |
| `superbash` | a bad `timeout` is validated first and thrown once — it must not spawn twice; an empty command is a usage error |
| `piread` | expects `hits` with no window (omit or set `offset`/`limit` to null), or a line window without `hits`; validates paging and `hits`; Pi sniffs file content and handles recognized images (rejecting `hits`), while other content goes to the native text pipeline |
| `piedit` | the whole ladder runs inside `withFileMutationQueue(absPath)`; a terminal failure throws from inside the queue — there is no built-in rung, so the sentinel is gone |
| `piwrite` | **one-shot only**, under the shared SDK file mutation queue; the content is piped as raw stdin bytes (never argv); cancellation does not imply rollback |
| `pidx` | **no ladder** — one-shot `execFile` per call (indexing is infrequent; a daemon would never amortize); failures throw to the model |

#### Request framing per tool

One JSON line per request; `id` is echoed verbatim (any JSON value), and the
client keeps a `nextId` counter plus a `pending` map keyed by id:

- `superbash`: `{id, command, cwd, timeout, env, stream}` — `env` is the **full
  child environment rebuilt per call** (see below); `stream: true` is set when
  an `AbortSignal` or `onUpdate` is present, enabling partial-output events.
- `piread`: `{id, path, offset, limit, hits, line_cap, cwd}` — `line_cap` caps one
  line's chars; absent = no cap (byte parity with the built-in); `hits` routes
  to the fused locate+read path and excludes `offset`/`limit`.
- `piedit`: `{id, path, edits, renderDiff}` — `renderDiff: true` asks the
  daemon to return the rendered `{diff, patch, firstChangedLine}` instead of
  the content pair.
- `piwrite`: no daemon rung — the extension spawns one-shot per call; its `--serve` transport (kept for the bench arms) frames each request as one `{"path","bytes"}` header line followed by exactly `bytes` **raw** body bytes, so bodies never pay the JSON tax of escaping and quoting. The serve loop best-effort grows its stdin pipe to 1 MiB (`F_SETPIPE_SZ`, raw `extern "C"` `fcntl` — no `libc` crate): the kernel's 64 KiB pipe default caps any feeder at one wakeup round trip per write.

Shell and edit parse complete UTF-8 frames and match replies to pending IDs.
Edit retains the pending request on cancellation and waits for its reply or
for worker termination. Read still uses its original read-only fallback ladder.

#### Failure taxonomy

| Failure | Class | Effect |
| --- | --- | --- |
| worker could not start before submission | availability | shell throws; edit may try one-shot |
| missing or invalid reply after possible shell/edit dispatch | outcome unknown | check shell effects or reread the file; no automatic replay |
| one-shot spawn error, empty output, unparseable JSON | terminal | thrown tool error + the one stderr failure line |
| envelope `error.kind` = `spawn` or `timeout` (`superbash`) | parity rethrow | rethrown in the built-in's thrown-error shape — a missing cwd or a timeout is a caller-visible error and must not fall open to a second spawn |
| envelope `error.kind` = anything else (missing file, EISDIR, …) | tool-level | thrown with the native message (byte-identical to the built-in's where the binary mirrors it) |
| `binary: true` (`piread`) | informational | stays on the native rung: the flag marks a NUL in the first 8 KiB, and the bytes are returned as lossy text |
| caller abort | cancellation | shell signals the reported process group; edit and write retain their queue slot until settlement |

#### Environment injection (`superbash`)

The daemon is long-lived but the environment is per-call: `buildEnv(ctx)`
rebuilds it for every request — copy `process.env`, drop the session-context
keys, set `PI_SESSION_ID` / `PI_SESSION_FILE` (from `ctx.sessionManager`),
`PI_PROVIDER` / `PI_MODEL` (from `ctx.model`), `PI_REASONING_LEVEL`, prepend
the agent `bin/` dir to `PATH` (case-insensitive `path` key), and default
`BASH_ENV` to the repo's `scripts/env.sh` when unset so an `nvm`-pinned node
resolves without per-command bootstrap. Sending env per request is what lets
one daemon serve a whole session without ever holding a stale environment.

When Node is already on PATH, the bootstrap does not load the `nvm` shell
function. Use the available Node unless the project requires a different
version. In that case, initialize the installed version manager in the same
call. A missing `nvm` function gets an error-only hint; Pi does not retry or
source new startup files on your behalf.

#### Live output and cancellation (`superbash`)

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

### Daemon protocol and lifecycle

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

#### Rust side

`serve()` loops `stdin.lock().lines()`, which is streaming (not
block-buffered): a response is emitted as soon as a request line arrives, so
the client never waits for EOF. Malformed JSON still produces an error envelope
with the id echoed when it is recoverable; an unreadable stdin or an unwritable
stdout ends the loop (parent gone). Exit code is always 0 — per-request
failures are envelope errors, not process failures.

#### Client side (the part that is easy to get wrong)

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
  (extensions/self-heal/bins.ts). A subsequent call may start a fresh worker. Manual
  equivalent: `npm run daemons:kill`.
- **Dying slots are refused**: a request entering a slot whose `dying` flag is
  set, or whose stdin is destroyed/ended, rejects immediately rather than
  writing into a pipe that will never answer.
- **Write-failure settles**: a write error is the *only* remaining failure
  signal once a pipe is destroyed, so the callback rejects unconditionally
  rather than gating on the pending entry still being present.
- **Process exit hook**: one `process.on("exit")` kills the live daemon.

---

### Process-group isolation

Every `--serve` daemon calls `setpgid(0, 0)` at startup
(`rust-tools/*/src/procgroup.rs`), putting it in a process group of its own.

Without this the daemon inherits the client's process group, and any group-wide
signal reaches it — `superbash`'s own `kill_tree` signals `-<pid>` on a command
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
  `runner.rs` already uses for superbash's shell children).

`setpgid` is POSIX.1 — present in glibc, musl, and Apple libSystem — and is
declared as a raw `extern "C"` symbol, so no `libc` dependency is added. On
non-unix the call compiles to a no-op. Verified by
`tests/integration/daemon-process-group.test.mjs`.

---

### Context shaping (compression)

The permission-gate **H1 cap** limits what reaches the model to **40 lines /
2 KB**. Two tools shape their output to that same budget so the gate passes the
result through instead of re-cutting it. Compaction is what stops context cost
from scaling with file or command output size. Measured per-tool savings
(native vs built-in bytes entering the transcript) live in
[`native-tools.md`](#context-shaping-what-enters-the-model).

| Tool | Strategy | Notes |
| --- | --- | --- |
| `superbash` | head-tail / error-priority | command-aware; failures keep a 2/3 tail, successes a 2/3 head |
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
- **Lossless elsewhere.** Full output is spilled to a temp file (`superbash`), or
  re-readable with a wider window (`piread`); `truncation` metadata is never
  rewritten, so the gate still sees true line counts.
- **Reversible.** `PI_READ_COMPRESS=0|false|off` disables `piread` compaction,
  restoring byte parity with the built-in `read`.

**Rejected edits.** Every replacement in a `piedit` batch matches the
same original file, and a rejected batch applies nothing. For duplicate
matches, read a small window around the intended occurrence and keep enough
unchanged neighboring text in both strings to identify it uniquely. If a
later edit targets text introduced by an earlier edit, merge them into a
single replacement. A subagent should not switch to a whole-file overwrite
when an edit fails; if a tool requires approval, it must stop and ask its parent.

**Blocked shell readers.** A literal bounded read feeding a recognized\nread-only filter can receive exact `piread` arguments for the source window.\nThis reads the source; it does not run the rest of the pipeline or promise\na spill file. The gate still blocks the original file-reading pipeline.\n\n**Clipped test results.** `superbash` recognizes direct `node --test`
calls, including a quoted path to Node. It prioritizes TAP failure names
and assertion diagnostics over routine passing output. The original output
remains recoverable when a Full output file is saved. The interactive
superbash renderer shows “Full output saved” instead of the temporary path.
The tool result retains the exact path for model and RPC recovery.
Both shell output limiters reuse that original artifact if they have to clip
the preview again. Otherwise it saves the shell text once, when possible.
The model gets a clipped preview and one recovery reference. If no reference fits, the result says not to retry blindly.
This keeps execution, preview rendering, and recovery separate, like
[Oh My Pi's shell artifacts](https://github.com/can1357/oh-my-pi/blob/main/docs/tools/bash.md).
The same diagnostic priority applies to TypeScript's local compiler when
invoked directly via Node (not just a bare tsc command).

**Clipped search results.** Start with scoped `rg -l` for filenames or
`rg -nH -o` for compact matches. For a clipped search that names a Full output
file, use `piread` with `offset: 1, limit: 20` on that file and follow the
reader's next offset only as needed. With `-o`, each matching substring
gets its own row, including repeats on the same source line. Offsets refer
to the saved output, not source lines. If the reader also clips a window,
reduce the limit; don't count the clipped window as complete. Plain `rg`
exit 1 means no matches; exit 2 is an error, even with some hits. This
recovers the original emitted output, not files skipped by the search
options. See the [offline recovery check](../benchmark/runs/superbash-search-recovery-office-2026-12-17.md).

Measured effect (model-visible bytes, `npm run bench:model-visible`): a
~1900-line read drops from 51,188 B to 2,040 B; a 10k-line shell output from
10,129 B to 173 B. Totals across the suite: 273,312 B → 15,569 B (−94.3%).

`superbash`'s pipeline applies four stages in order — `strip_ansi`, `dedup_repeats`,
then a strategy (`error_priority` for Test/Build commands, `head_tail`
otherwise), each skipped when the text already fits the budget. The stages are
copy-on-write over one shared line split: piped output is ANSI-free and
fold-free in the common case, so the stream is neither copied nor re-split per
pass (`strip_ansi_cow` borrows when no ESC byte exists; `dedup_lines` borrows
when nothing folds; `error_priority_lines` / `head_tail_lines` take the
pre-split `&[&str]`). The fold case rebuilds the text and re-splits through the
public wrappers — the rare path.

---

### Envelope serialization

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

### Shared techniques

| Technique | Where | Why |
| --- | --- | --- |
| Reused read buffer, no per-line allocation | `piread` (chunk scan + `memchr`), `superbash` (`read_until`) | one allocation per file, not per line |
| Saturation fast path | `piread` pipeline | once the head buffer is full, later selected lines are counted but never decoded — byte-identical, ~2x on a 5.7 MB read |
| Buffered reader with explicit capacity | `piread` (64 KiB) | amortizes syscalls on large files |
| `Cow<str>` for non-mutating normalization | `piedit` | ASCII fast path allocates nothing |
| Lazy shared view (`FuzzyView`) | `piedit` | removes O(edits × content) normalization |
| SWAR escape scan | `piread`, `piedit`, `superbash` envelopes | ~2.5× faster JSON escaping, no dense-text regression |
| One reused response buffer | all `serve.rs` | no per-response allocation |
| `skip_serializing_if` | envelopes | halves envelope size where a field duplicates the payload |
| Incremental UTF-8 decode | `superbash` accumulator | chunk boundaries never split a character |
| Copy-on-write stage pipeline | `superbash` compress | ANSI-free / fold-free output borrows the stream — no copy, no re-split |
| One shared line split | `superbash` compress | `error_priority_lines` / `head_tail_lines` take `&[&str]`; one `Vec`, not three |
| Line-ring compaction window | `superbash` accumulator | `snapshot()` re-splits only the display window, never the whole tail |
| Single-materialization envelope | `superbash` | `into_full_text` + `cap_full_output` read the stream once; `structuredContent` derives from the same buffer |
| Spill-to-file above a cap | `superbash` accumulator | bounded memory with lossless recovery |
| `(size, mtime_ns)` freshness key | `pidx` | O(changes) warm runs |
| Output reuse on a no-op warm run | `pidx` | the extract file is a pure function of the store, so an up-to-date file is never rewritten (15 MB per call removed) |
| Parallel independent probes | `docheck` | one `--help` spawn per (binary, flag) pair resolved across cores; indexed results keep findings byte-identical (3.0 → 1.9 s) |
| Byte-range + atomic rename store | `pidx` | crash-safe single-file cache |
| `setpgid(0, 0)` | all daemons | group-wide signals cannot reach the daemon |
| ref/unref refcounting | extensions | idle daemon costs nothing; in-flight request keeps the loop |
| Node-style error codes | `piread`, `piedit` | the built-in interpolates `ENOENT`/`EACCES` into messages |

---

### Glossary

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
| **Oracle** | The stock built-in tool the native path must byte-match — parity source of truth, see [`native-tools.md`](#native-tools) |

---

## Rust Tool Optimization Workflow

Purpose: change a native tool's hot path without changing its observable output.
Applies to every crate under `rust-tools/` — the parity and envelope contracts
differ per tool, the procedure does not.

Rule of thumb: the risky part of a native-tool optimization is never the speed,
it is the byte the refactor quietly stops emitting.

### 1. Model the cost before editing

Three numbers decide whether the work is worth doing:

- **fixed cost** — spawn plus protocol. Time the tool's no-op path; treat the
  smaller repeat as the floor (piread's `--version` costs ~3.1 ms).
- **slope** — time the same call over three input sizes (for example 2.5k, 25k,
  250k lines) and subtract. The slope is the only part code change can move.
- **share of budget** — when fixed cost dominates, the lever is the daemon and
  the dispatch ladder, not the algorithm.

A tool whose slope is invisible at real input sizes needs no optimization,
however satisfying the rewrite is. Write the three numbers down before touching
code; they are also the baseline the change is judged against.

#### Attribute cost by stage

Use [The Rust Performance Book](https://nnethercote.github.io/perf-book/) as
this workflow's reference. Start with its [profiling chapter](https://nnethercote.github.io/perf-book/profiling.html):
sample a representative workload with an optimized build that retains line
information. Keep that build separate from the live binary. Check wall-clock
latency as well as CPU samples: waiting on a child or on I/O is not a Rust CPU
bottleneck. Use the book's techniques as candidates for measured hotspots, not
as changes to apply to every tool.

A single end-to-end number cannot tell you which stage to fix. Add temporary
in-process timers around the pipeline's stages, run the bench, then remove the
timers — the probe is scaffolding, the numbers are the output. This is how the
superbash rework below was aimed: three full-stream passes plus a per-line `String`
malloc showed up as stage costs, not as a vague "compression is slow".

Record which axis you are moving. Milliseconds and tokens are different goals:
the superbash head-tail strategy was chosen to cut *output bytes* (−98.3% for a 10k
line command), and that decision would look like a regression if judged only by
wall clock.

### 2. Freeze the current build

Keep the pre-change binary as the oracle. Build a scratch copy of the workspace
whose `members` lists only the crate under change, revert the candidate edits in
that copy, and build it in release mode. Without that binary, "output is
identical" is an opinion rather than a measurement.

### 3. Pin the seam's contract first

Write characterization tests that describe what the seam *produces*: input bytes
to output segments, input request to output envelope. Run them against the
unchanged code — they must pass before the swap and after it.

Put them where the seam lives (`src/*.rs` test module), not at the tool's edge:
the edge is already covered by the parity suites, and the edge will not tell you
*which* internal rule broke.

### 4. Change one seam

Keep struct names, method signatures and ownership; replace only the internals.
Prefer the smallest seam that contains the cost — one method of one type, so
every caller keeps receiving exactly the bytes it received before.

Never add a rule that special-cases an input shape inside accounting logic. Two
accounting rules for one quantity is how the compaction gap bugs shipped; the fix
was one consistent rule, not a third exception.

### 5. Verification ladder

Run in this order; each step catches a different class of mistake.

1. `cargo test -p <crate>` — unit plus characterization.
2. `cargo clippy -p <crate> --all-targets` — none of these crates allow dead code.
3. Release build, then install through `scripts/lib/install-native.sh`: it stages
   and renames (a live daemon keeps the old inode) and re-signs for macOS.
4. `npm run daemons:kill` — otherwise a running daemon serves the *previous*
   binary for the rest of the session.
5. `npm test` — parity suites against the built-in oracle, plus cross-layer tests.
6. `npm run typecheck`, `npm run doc:check` (the one pre-existing finding is the
   baseline), `npm run gate:eval` (92/92 fixtures, recovery 0.93).
7. `npm run audit:bin-diff` with the frozen binary as old and the new build as
   new; add `--serve` with a recorded request stream to cover the daemon path.

Step 7 is the only step that compares old against new directly. The parity
suites compare the new build against the built-in tool, which answers a different
question: both can be green while the new binary differs from the old one.

### 6. Measure honestly

Interleave the two builds (A/B/A/B per round) instead of running one and then the
other, and run the same binary twice to publish the noise floor beside the delta.
Single-run per-arm numbers swing 25-40% on a developer machine; without a floor
any claimed win is unfalsifiable.

Report slope changes separately from small-input latency. Small inputs are
fixed-cost dominated and will not move, which is correct rather than a failure.

### 7. Land

Changelog entry proposed, not written; no commit, tag or version bump without
explicit permission.

Worked examples (measured here): [below](#rust-tool-optimization-worked-examples-measured-here).

### Traps already paid for

- **Stale daemon.** After a reinstall the daemon keeps serving the previous
  binary; session audits then report phantom drift that looks like a regression.
- **Budget mismatch.** A compaction target must equal the consumer's cap
  (permission-gate H1: 40 lines / 2 KB) or the output is re-cut downstream and
  the savings never reach the model.
- **Per-line reads vs. chunked search.** Swapping per-line reads for a chunked
  buffer search helps only where the scan is the slope: measured ~15% on a
  250k-line read, zero below 25k lines.
- **Dead-after-the-scan state.** Before skipping work, prove nothing reads the
  state it maintained: `HeadTruncator::lines_seen` was bumped on every saturated
  line and never read again, which is what made the fast path byte-identical;
  verify it against the frozen binary, never by inspection alone.
- **Accounted vs. rendered lines.** Any line accounting must explain blank
  separators and trailing empty segments; those are the one-line drifts that made
  an elided line look covered.

### Related

- [Rust Tools Architecture](#rust-tools-architecture) — crate layout, dispatch ladder, envelopes.
- [Diagnosis and change discipline](../prompts/critical-thinking.md) — change ladder, root cause, deployment.
- `tests/README.md` — entry points for every audit and bench driver.
- [../research/piread-compaction-approaches.md](../research/piread-compaction-approaches.md) — compaction methods tried, with
  outputs and verdict.
- [../research/benchmark-observability.md](../research/benchmark-observability.md) — which per-call measurements to record
  (queue vs work time, raw vs output bytes) so the next optimization starts with
  data instead of a hunch.
- Rejected speed ideas, measured in this repo (mmap shared
  state, `repr(C)` cross-process struct, telemetry sidecar, binary context
  injection), each with the reason it failed.

---

## Rust tool optimization: worked examples (measured here)

Use these as scale references, not as targets; they show what a given class of
change buys in this codebase.

**superbash copy-on-write rework** — the reference success case. Technique: borrowed
fast paths (return the slice when nothing needs rewriting), one shared split
instead of three, no per-line allocation. Wire bytes unchanged, so every parity
suite stayed green. Measured on `seq 50000` (~290 KB / 50k lines), one-shot CLI:
`strip_ansi` 394 µs to 27 µs, `dedup` 2.06 to 1.64 ms, `head_tail` 1.93 to
0.72 ms, `compress_output` 9.6 to 2.5 ms, end-to-end p50 19.7 to 13.4 ms (−32%).
The full stage table lives in [Rust Tools Architecture](#rust-tools-architecture) (context shaping).

**piread scan and decode** — a slope-only win, in two steps. Technique one:
replace per-line `read_until` with a `fill_buf` plus `memchr` search, same
`Segmenter` contract (~15% on a 250k-line read). Technique two: stop decoding and
buffering selected lines once the head buffer is saturated — they can never be
rendered, and the only field such a call still moved was a counter nothing reads
after the scan. Combined, a 250k-line / 5.7 MB read went from 15.7 ms to 7.9 ms
median (5 interleaved rounds), with a 2,500-line read flat at ~2.2 ms. Output was
byte-identical over 128 corpus x argument cases, CLI and daemon
(`npm run audit:bin-diff`). Lesson: a change that only removes per-line overhead
will not move small-input latency, and that is correct rather than a failure.

**piedit large-file path** — a measured dead end, and that is the point. The
suspect was `normalizeForFuzzyMatch`'s whole-content NFKC, which duplicate
counting triggers even for exact edits. Stage timers on 589 KB / 60k lines:
normalize 63 µs, line-ending detection 604 µs, apply 2.7 ms, envelope 2.3 ms —
about 5.7 ms in-process against ~17 ms end to end, so the rest is I/O (read,
write, and 1.18 MB of `baseContent`+`newContent` on stdout). The borrowed-view
guard still landed, because it is right: NFKC is skipped when the content is
ASCII with no trailing whitespace, and the `expect` panic on the view became a
fallback. It is worth ~0.5 ms — below the bench's noise floor. Lesson: the
obvious suspect can be under 5% of the call; twenty minutes of stage timers
prevents a rewrite that buys nothing.

**superbash accumulator** — the smallest useful win, found by the same stage timers.
`append_decoded_text` scanned each chunk three times: once for newline offsets, once
to count newlines, once for the trailing partial line. The count falls out of the
first loop for free. Measured −0.87 ms on a 290 KB / 50k-line command (12.71 →
11.84 ms median, 5 interleaved pinned rounds, ~7%), byte-identical output, and no
change on small commands. Lesson: scan-count duplication hides in plain sight — the
three scans were on adjacent lines, each individually reasonable.

**pidx warm run** — the largest win in the crate set, and it is a deletion of work.
The indexer already skipped rewriting its 15 MB store when nothing changed, but it
still rewrote the 15 MB extract file that is a pure function of that store. Warm run
444 → 28 ms median (~16x), full re-parse unchanged at ~2.1 s, extract output
byte-identical, and a truncated or missing file is still rebuilt. Lesson: check every
artifact a run writes, not just the one with the clever skip flag — the second file
was the entire cost.

**docheck probes** — parallelism where the work is process startup. `strace -f -e
execve` counted 2,771 child processes per run: one `--help` spawn per
(binary, flag) pair, with git's help path dragging `man` and its formatter along,
plus 112 `bash -n` block probes. The probe loop was already isolated behind
`flag_by_key`, so resolving it across cores was a contained change — results are
indexed, so findings stay byte-identical. 3.0 → 1.9 s on four cores; the rest is
the serial `bash -n` phase. Lesson: look for the loop that is already separate
from the output-formatting logic; parallelising that one keeps parity trivial.

**piwrite serve-protocol rework** — the framing was the ceiling, not the disk.
Technique: replace JSON request bodies, whose parse-and-copy path capped the
serve feeder at 59 MB/s, with raw length-prefixed frames read into one reused
1 MiB buffer, and enlarge the stdin pipe with `F_SETPIPE_SZ` — at the 64 KB
default every write costs a wakeup round-trip; enlarged, a kernel-fed stream
sustains 1.0-1.2 GB/s (async JS feeder 905 MB/s). Against the built-in write,
4 KB serve went 0.291 → 0.136 ms/op (2.1x) and the 100 MB one-shot 480 → 904
MB/s (1.88x). Caveat: large-serve cases that still looked slow in-bench were
traced to kernel dirty-page throttling — the regime switches once the run owes
~100-150 MB of unflushed pages — not to the tool. Stage tables and raw frames:
[../benchmark/piwrite/results/summary-2026-11-05-rawframe3.md](../benchmark/piwrite/results/summary-2026-11-05-rawframe3.md).
Lesson: when throughput is the goal, size the pipe and the framing before
blaming the serializer.

**Fixed cost usually wins the ranking.** In-process tool-handler time is ~96 µs
mean / 81 µs p50 per call, while a one-shot spawn is ~3.1-3.5 ms and a warm
daemon answers at ~0.08 ms p50. For a short call, moving from one-shot to daemon
is worth ~40x; micro-optimizing the same call's algorithm is worth a fraction of
one percent. Optimize the rung before optimizing the code.
