# Paired Chrome MCP gallery workflow · 2026-12-31

Office Mac Apple Silicon, Node 24.3.0, installed Chrome 159.0.8154.113, official chrome-devtools-mcp 1.13.0. Compare the exact immediate predecessor `92fe1fecc4ca7e74568b9113955a6bc7cfa7ed69` versus `f8504f6`. Identical synthetic localhost fixture, one isolated warm Chrome process with disposable profile. Four runs per arm, desktop 1440×900 and narrow 390×844, balanced arm ordering. Setup, independent DOM geometry probes, screenshots and close are equal and excluded from measured calls/output bytes; task wall includes the independent state probe. No live customer page, model or user credentials used.

| Arm | Assertions | Tool requests | Text bytes | Median browser ms | Median task wall ms |
|---|---:|---:|---:|---:|---:|
| Predecessor: separate click + find | 30/30 | 6 | 702 | 535.51 | 763.05 |
| Predecessor: official click(includeSnapshot) | 30/30 | 4 | 1,608 | 516.59 | 730.85 |
| Updated: click(afterFind) | 30/30 | 4 | 413 | 536.95 | 750.74 |

All 90 assertions passed. Each viewport's screenshot PNG SHA-256 was identical across all arms and geometry matched exactly. State checks cover selection, empty B/no stale gallery, return A/three figures, heading, visibility, image above label, narrow wrapping, and exactly two clicks. Narrow viewport uses official `emulate` because desktop window resize enforces minimum width. This is **Pi synthetic fixture evidence, not Verify Admin production visual QA**. Native official full snapshot was already a one-request option; compact response is 74.3% smaller than it, and 41.2% smaller than separate lookup, with 33.3% fewer measured requests versus separate. Browser time is effectively unchanged, not a demonstrated task-level model latency or token saving. One prior two-arm pass also passed 60/60. No native rewrite needed.

## Reproduce

From the checkout root (installed official MCP and Chrome required; no dependencies installed):

```sh
root=$(mktemp -d /tmp/pi-paired.XXXXXX)
trap 'rm -rf "$root"' EXIT
mkdir "$root/before" "$root/after"
git archive 92fe1fe extensions/chrome-devtools-mcp | tar -xf - -C "$root/before"
git archive f8504f6 extensions/chrome-devtools-mcp | tar -xf - -C "$root/after"
node benchmark/browser-gallery-replay.mjs "$root" "$PWD" '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
```

No model call is made by the replay. Follow up only with an approved, bounded fresh-session model pair on equal criteria; record actual tool turns, output bytes, reported tokens and wall time, and only compare equivalent passing outcomes. Do not generalize this small fixture to arbitrary pages, claim screenshot equivalence across different platforms, or use this runner against existing tabs.
