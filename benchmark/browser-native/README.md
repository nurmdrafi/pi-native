# Native Chrome MCP feasibility: structured snapshot lookup

**Verdict: keep the official Chrome DevTools MCP.** This experimental executable is not integrated into Pi and must not be used to access a live browser. The pinned installed package is `chrome-devtools-mcp@1.13.0` (Apache-2.0). Its Chrome DevTools/Puppeteer integration is substantially broader than this parsing leaf.

## Measured results (Apple Silicon Office Mac, 2026-12-31)

Node 24.3.0; Rust 1.100.1 release, `serde_json` 1.0.157. Seven alternating warm batches per arm after 20 lookup warmups; 300 iterations for 401 nodes, 100 for 4,001 nodes. Each pair consumes byte-identical fixture JSON and computes the same lookup. These are synthetic structured accessibility-tree fixtures derived from the checked-in stub, not live customer pages. Exact oracle parity: **12/12** cases covering normalization, quotes, Unicode, state markers, invalid IDs, missing labels, truncation/cap, and over-budget traversal. The oracle is the existing `findElements` with its `parseFind` criteria. Only unscoped structured lookup is covered, not legacy text parsing, scoped region selection or provider-specific payload variations. The 12-case corpus is not proof of full Unicode/JSON equivalence (context-sensitive case conversion and lone UTF-16 surrogates remain unvalidated).

| Nodes / JSON bytes | JS warm lookup | Rust warm lookup | JS parse + lookup | Rust parse + lookup |
|---|---:|---:|---:|---:|
| 401 / 55,275 | 136.3 µs | 106.5 µs (1.28× faster) | 254.3 µs | 324.0 µs (27.4% slower) |
| 4,001 / 559,365 | 1,217.4 µs | 1,011.7 µs (1.20× faster) | 2,490.4 µs | 3,169.7 µs (27.3% slower) |

11 alternating no-op process launches: Node median 35.06 ms (including module load), native 2.47 ms. This cold-start advantage does **not** transfer to the current persistent resident MCP process. A new per-call process would introduce avoidable overhead. No network or live browser used, no installations. The `cargo fmt` component was absent; no toolchain modification attempted. Production replacement is not approved or validated.

Today's aggregate browser workflow points to a different bottleneck: the intensive 94-call segment recorded ~27 seconds browser tool execution versus ~1,074 seconds model response time. Four elevated permission waits elsewhere accounted for ~120 seconds. Replacing a sub-millisecond-to-millisecond parser cannot address those costs. Optimize task round trips, use the existing persistent MCP, and avoid unnecessary permission retries.

## Native official MCP functionality versus this prototype

| Area | Existing official MCP / Pi bridge responsibilities | Native benchmark coverage |
|---|---|---|
| CDP transport and session ownership | Remote debugging transport, targets, attach/detach, origin/lease checks | None; no WebSocket or CDP connection. |
| Accessibility / UID lifecycle | Real AX tree snapshots, fresh UID mapping, stale element recovery | Only lookup over passed structured fixture IDs. Does not generate UIDs or attest visibility, reachability, or action success. |
| Input, navigation, screenshots | Puppeteer locator input, frame focus, dialogs, network waits, screenshot capture | None. |
| Console / runtime / network / performance | Chrome and DevTools APIs, traces, inspections, data redaction | None. |
| Cancellation, approval and scope | Mutation dispatch boundaries, operator approval, lease verification, origin change and stop semantics | None; never bypass current bridge. |
| OS parity | Existing macOS/Linux support and process lifecycle | Built on one Apple Silicon Mac only; no Linux run. |
| Dependency support | Installed official package and existing local Chrome | Offline Rust dependencies sufficient for JSON lookup only, no cached CDP/WebSocket dependency established. |

Official installed source `out/Default/gen/src/tools/input.js` declares `click(includeSnapshot: bool)` (default false) and emits a post-click snapshot when requested. Where a fresh full tree is needed this is already a one-request click+snapshot baseline, though output can clip. Pi's bounded `afterFind` is a different one-request option for known labels; it returns matching accessible snapshot rows, not independently verified visible/interactive state. Use `expectText` for visible text confirmation, scoped probes for actual conditions, and screenshots for visual evidence. No assertion that the native benchmark implements click or any of these behaviors.

## Reproduce offline (requires locally cached dependency versions)

From the checkout root, on an authorized development machine:

```sh
target=$(mktemp -d)
trap 'rm -rf "$target"' EXIT
CARGO_TARGET_DIR="$target" cargo build --locked --offline --release --manifest-path benchmark/browser-native/Cargo.toml
node benchmark/browser-native/bench.mjs "$target/release/browser-native-feasibility"
```

The harness first asserts exact JSON results against the JS oracle, then prints measured warm medians and startup separately. No production runtime, permission policy, user session logs, or Chrome profile is read by this benchmark.
