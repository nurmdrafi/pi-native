# Freehand Pi (v2)

Freehand Pi is the `freehand` profile of pi-native, not Microsoft's FreeHand executable. It runs the normal Pi CLI with [the branch settings](../settings.json) and [the standard repository guidance](../AGENTS.md). Microsoft's FreeHand is a separate benchmark arm.

## What loads

- **Startup:** Superbash is the default model-facing shell. Pi's built-in read, write, edit, and Bash are disabled by this profile. Normal Pi context-file discovery still applies.
- **On demand:** Optional tool schemas stay out of the initial prompt. Use commands such as `/pidx on`, `/media on`, or `/extension on <name>` where available. See the [extension guide](../extensions/README.md) for names, requirements, and activation behavior. The permission gate is opt-in; this is not an OS sandbox.
- **Setup:** Setup and refresh build Superbash, pidx, and docheck. The history indexer pidx loads for matching requests or on explicit activation. Docheck is a local documentation check, not a registered model tool.
- **Retired on Freehand:** `piread`, `piedit`, `piwrite`, and `outline` are no longer shipped. Superbash handles file commands; the Pi upgrade replay exercises three repairs with the permission gate enabled. Historical benchmark results retain the original tool names and configuration.

```mermaid
flowchart TD
  U["User request"] --> P["Standard Pi CLI + repository guidance"]
  P --> S["Superbash: default shell tool"]
  S --> D["Rust shell worker"]
  D --> O["Compact result and exit status"]
  D -. "large output" .-> L["Local recovery log"]
  P -. "explicit invocation" .-> E["Optional extensions and tool schemas"]
  P -. "matching history request" .-> H["pidx for that turn"]
```

The [Superbash pipeline](native/superbash.md) documents execution and recovery in more detail. The [native tool guide](native-tools.md) identifies the binaries that still ship and links to the retired tool diagrams and implementation notes through the historical guide.

## Benchmarks

- [v1 main vs. v2 Freehand Pi](../benchmark/runs/main-v1-vs-freehand-v2.md): six matched live tasks, with the SDK-vs-CLI limitation disclosed.
- [Superbash vs. built-in Bash](../benchmark/runs/superbash-local-check-2026-12-18.md): isolated short-command latency and text parity.
- [Microsoft FreeHand comparison](../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md): a separate baseline, not the v1 comparison.
- [Superbash TypeScript diagnostic recovery](../benchmark/runs/superbash-long-typescript-diagnostics-2026-12-19.md): offline evidence, not a live rollout or token measurement.
- [SymPy rerun](../benchmark/runs/sympy-verified-command-macos-2026-12-19.md): lower token use did not turn a failed repair into a pass.

For a local CLI startup check without model inference, run:

```sh
printf '%s\n' '{"type":"get_commands"}' | pi --offline --no-session --mode rpc
```

This checks command discovery. It does not measure provider tokens. The [first-request startup report](../benchmark/runs/freehand-pi-startup-2026-12-18.md) and [failed-build replay](../benchmark/runs/freehand-build-recovery-2026-12-18.md) describe older Bash-only profiles; don't use them as current default measurements.
