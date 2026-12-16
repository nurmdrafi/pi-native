# Offline harness comparisons, 2026-12-16

These are synthetic or local test-provider measurements on a Linux runner, not normal-use latency, model quality, or provider-billed tokens. Earlier benchmark reports retain their original versions and workloads.

| Check | Before | After | Verification |
| --- | ---: | ---: | --- |
| Offline Pi startup, `piedit` guidance | 11,821 B | 11,117 B | Rendered startup sections plus tool definitions with the pinned Pi CLI and local scripted provider; change: `900d934`. |
| Offline Pi startup, `pibash` guidance | 11,117 B | 10,718 B | Same measurement; change: `32c7441`. The output cap is unchanged. |
| Dense `piread --hits` median wall time | 63.82 ms | 52.98 ms | One million matching lines, 24 interleaved one-shot runs per arm; identical 1,733-byte CLI outputs; change: `e72053b`. |
| Dense `piread --hits` median peak RSS | 16.54 MiB | 14.62 MiB | Same fixture and runs. The result does not describe normal or sparse reads. |

The startup fixture is [startup-prefix.mjs](../../tests/tools/bench/startup-prefix.mjs). Run it from a checkout with the locked npm dependencies installed, and compare measurements from the same Pi version, mode, and fixture. For dense locate, compile each revision with Rust 1.100.1 using the release profile, generate one million copies of the UTF-8 line `sym` followed by LF in a single file, alternate the two binaries with `piread --path <fixture> --hits sym`, and compare exact stdout before interpreting timing or memory measurements. Event durations are not end-to-end task latency.

## Warm pidx output integrity

A separate macOS synthetic run used 180 unchanged sessions, each with 110 synthetic tool-call entries. Each arm used its own warm state and output path. In 24 interleaved runs per arm, both reused all 180 cached extracts, parsed none, and emitted identical 6,615,540-byte JSONL. Median elapsed time was 2.522 ms before and 2.906 ms with byte verification. The 0.384 ms difference is the cost of checking that fixture's existing output, not a full-workflow speed estimate.

In the separate one-session regression, a stale output with the same byte length was left untouched before the fix. The patched binary repaired the stale output using the warm cache and still left already-correct output untouched. See [the CLI regression](../../rust-tools/pidx/tests/workflow_audit.rs).
