# Native tools

Freehand builds three Rust binaries. Only Superbash is advertised to the
model at startup. See the [Freehand profile](freehand-experiment.md#what-loads)
for the complete startup and on-demand behavior.

| Binary | Role | When it runs |
| --- | --- | --- |
| [Superbash](native/superbash.md) | Shell commands, file reads and edits, and verification | Pi registers it by default and starts the Rust worker on first use |
| [pidx](native/pidx.md) | Compact session history and usage reports | A matching history request or explicit activation; not in the initial tool list |
| [docheck](native/docheck.md) | Repository documentation checks | A local CLI run by `npm run doc:check`; not a registered model tool |

Build them from [the Rust workspace](../rust-tools/Cargo.toml).
The [development guide](development.md) covers setup and testing.
Other optional features, including image inspection and the permission
gate, are listed in the [extension guide](../extensions/README.md).

## Rust Tools Architecture

### Generic dispatch ladder

The active Superbash extension submits each command once to its worker.
It does not fall back to Pi's built-in Bash or retry through the one-shot
Superbash CLI. If a worker reply is lost after submission might have
occurred, inspect the command's effects before retrying. The one-shot CLI
is available for deliberate standalone use and testing.

### Daemon protocol and lifecycle

The [Superbash extension](../extensions/superbash/index.ts) starts
`bin/superbash --serve` on demand and uses request IDs to match NDJSON
replies. It sends the current working directory and environment with each
request. `SUPERBASH_BIN` can select a specific binary for an isolated test.

### Process-group isolation

The shell runs in a process group separate from the daemon.
Timeout and cancellation target the shell group, not the daemon.
See [execution and cancellation](native/superbash.md#execution) for details.

## Context shaping: what enters the model

Superbash bounds the displayed output and keeps the exit status. When it
saves a full transcript, use the returned recovery reference for targeted
reads instead of rerunning the command. Check the recovered output when
the preview omits a diagnostic. The shell's output, exit status, and
model-visible preview are separate things to verify.

## Rust Tool Optimization Workflow

Measure the current build first. Change one stage at a time, then verify
exit status, output and recovery parity, diagnostic visibility, and
side effects with matching fixtures. Report offline timing and preview
size separately from live model token usage. See the
[benchmark guide](../benchmark/README.md) and [recorded runs](../benchmark/runs/).

## Historical implementations

`piread`, `piedit`, `piwrite`, and `outline` are retired on Freehand.
Their previous architecture, options, and performance examples are in the
[pre-retirement guide](https://github.com/nurmdrafi/pi-native/blob/7983101a5ab2b5462c51f92f84adbd3f0606e216/docs/native-tools.md).
See [historical performance notes](native-tools-performance.md) for the
recorded trials. Those results do not describe the default Freehand profile.
