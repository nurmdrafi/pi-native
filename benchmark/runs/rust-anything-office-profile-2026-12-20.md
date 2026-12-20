# Rust Anything: Office Mac port triage

Rust Anything 5.0.2 profiled pi-native `1d00da4` on the Office Mac with
Node 24.23.0 and Pi SDK 1.10.0. Both fixtures used a temporary home and a
scripted local provider, with no model API calls. No new Rust port was enabled.

| Fixture | Verification | Rust Anything result |
| --- | --- | --- |
| Prompt and skill expansion | Both expected prompts and both shell results matched | 0.63% repository self-time; no portable hotspot |
| 100-turn Superbash SDK replay | 100/100 tool results verified per run; 196,000 result bytes in each of the plain, profiled, and V8 runs | 0.58% repository self-time; no hotspot listed |

A separate V8 CPU profile of the same 100-turn replay classified 5,233 ms
as idle, 293 ms as Node runtime, 195 ms as dependencies and 33 ms as checkout
code. The largest checkout frame was `buildEnv` in the Superbash bridge
(15.2 ms sampled in total across 100 calls). The fixture deliberately waits
40 ms per shell call, so idle time is not evidence of a harness bottleneck.
These single-profile samples identify where to investigate; they are not
speedup estimates or measurements of Rust subprocess CPU.

**Decision:** Do not port `buildEnv` on this evidence. It copies the current
process environment and preserves per-session values; a bridge would still
have to move that data. Profile cold first-request startup separately, then
compare warm and cold module-loading cost before selecting a port.

## Reproduce

From the repo root, with the matching Pi dependencies and Superbash installed:

```sh
scratch=$(mktemp -d)
mkdir "$scratch/home" "$scratch/tmp" "$scratch/replay"
HOME="$scratch/home" TMPDIR="$scratch/tmp" rust-anything profile --lang ts --json . -- \
  node benchmark/resource-compat-offline.mjs
HOME="$scratch/home" TMPDIR="$scratch/tmp" rust-anything profile --lang ts --json . -- \
  node benchmark/freehand-process-tree.mjs "$scratch/replay" 100
```

For the separate V8 attribution, use a fresh replay directory with the same
worker and run `node --cpu-prof --cpu-prof-dir=<scratch>` in place of the
Rust Anything invocation. Do not compare these profiles with external
harness scores or treat the output byte count as tokens.
