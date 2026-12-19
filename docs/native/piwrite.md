# piwrite — native file-write pipeline

Historical reference: this tool is no longer shipped on Freehand. Its source and fixtures are available at revision `7983101`.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/piwrite-pipeline-dark.png" />
    <img src="../assets/diagrams/piwrite-pipeline-light.png" alt="piwrite pipeline" width="960" />
  </picture>
</p>

▶ Explore the interactive view: [piwrite pipeline](https://htmlpreview.github.io/?https://github.com/nurmdrafi/pi-native/blob/main/docs/assets/diagrams/piwrite-pipeline.html)

One invocation reads raw bytes from stdin to EOF, creates parent directories
recursively, and writes the bytes verbatim — binary-safe, no newline
translation. Dispatch is **one-shot only** (see the framing table under
[Generic dispatch ladder](https://github.com/nurmdrafi/pi-native/blob/7983101a5ab2b5462c51f92f84adbd3f0606e216/docs/native-tools.md#generic-dispatch-ladder)): a write is one process
lifetime of work, so the extension spawns `bin/piwrite --path <resolved>` per
call with the content piped over stdin, never argv. The `--serve` transport
exists for the benchmark arms and is not wired into dispatch.

### Module map

| File | Role |
| --- | --- |
| `cli.rs` | hand-written parsing: `--path <P>`, `--serve`, `--help`, `--version` |
| `main.rs` | one-shot run; `stream_to_file` copies stdin → file through ONE reused 1 MiB buffer — one read + one write syscall per MiB, the body never held whole; parents created mkdir-recursive |
| `serve.rs` | protocol v2 framing: one `{"path","bytes"}` header line + exactly `bytes` raw body bytes (bodies never pay the JSON tax); one response line per request, in order; `bytes` never pre-allocated; pipe best-effort grown to 1 MiB (`F_SETPIPE_SZ`, raw `extern "C"` — no `libc` crate); `bytes` sanity cap 2^40 |
| `envelope.rs` | `{"ok":true,"path","bytes"}` / `{"ok":false,"error"}`; exit 0 ok, 2 usage, 3 I/O, 1 framing |
| `procgroup.rs` | own process group, so a group-wide kill from the client side cannot take the daemon down |

### Failure modes (`--serve`)

Malformed framing (bad header line, missing/non-numeric/oversized `bytes`,
unterminated header at EOF) is unrecoverable on a byte stream: one error
line, exit 1. EOF mid-body answers `truncated body` and exits 0 — the
arrived prefix stays on disk; callers needing all-or-nothing write to a temp
path and rename. A per-request I/O failure answers an error envelope, drains
the remaining body bytes to keep framing in sync, and continues.

### Extension boundary

The envelope is turned into the built-in write's `Successfully wrote to
<path>` result text; the interactive renderers are at parity with the
built-in write. `PI_WRITE_BIN` overrides the binary path for parity tests;
registration is unconditional. Same-path writes and edits share Pi's SDK
mutation queue. A queued abort does not spawn; an in-flight write retains its
slot until the child settles. If the target is a directory or a parent
component is a file, check the destination and retry with a file path under
an existing or creatable directory. If a write may have started but no result
came back, inspect the target before retrying.

### Benchmark

[Historical raw CLI benchmark](../../benchmark/piwrite/results/summary-2026-11-05-rawframe3.md):
4 KiB p50 was 0.283 ms stock, 6.262 ms one-shot, and 0.136 ms serve.
The extension uses one-shot, not serve; neither raw CLI result measures its
latency. The 100 MB raw one-shot arm measured 904 MB/s versus 480 MB/s stock.

