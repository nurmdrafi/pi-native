# pi-native runtime profile

`freehand` is the pi-native R&D branch, not a product name or Microsoft's FreeHand executable. It runs the normal Pi CLI with [the branch settings](../settings.json) and [the standard repository guidance](../AGENTS.md). Microsoft's FreeHand is a separate benchmark arm.

## What loads

- **Startup:** Superbash is the default model-facing shell. Pi's built-in read, write, edit, and Bash are disabled by this profile. Normal Pi context-file discovery still applies.
- **On demand:** Optional tool schemas stay out of the initial prompt. Use commands such as `/pidx on`, `/media on`, or `/extension on <name>` where available. See the [extension guide](../extensions/README.md) for names, requirements, and activation behavior. The permission gate is opt-in; this is not an OS sandbox.
- **Setup:** Setup and refresh build Superbash, pidx, and docheck. The history indexer pidx loads for matching requests or on explicit activation. Docheck is a local documentation check, not a registered model tool.
- **Verification:** The Pi upgrade replay exercises three Superbash repairs with the permission gate enabled.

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

The [Superbash pipeline](native/superbash.md) documents execution and recovery. The [native tool guide](native-tools.md) describes the three current binaries.

## Verification

Use the [offline benchmark guide](../benchmark/README.md) for current checks.
Historical evidence is indexed separately in the [evidence archive](historical-evidence.md).

For a local CLI startup check without model inference, run:

```sh
printf '%s\n' '{"type":"get_commands"}' | pi --offline --no-session --mode rpc
```

This checks command discovery. It does not measure provider tokens.
