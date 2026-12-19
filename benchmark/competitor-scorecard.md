# Pi Native competitor scorecard

This scorecard separates local executable launch, scripted tool loops, and
browser workflows. It does not rank different models or treat missing data as
a loss. The host was the same arm64 Home Mac; disposable homes and fixtures
kept the tests separate from user credentials and sessions.

## Codex: CLI launch, automation, and workspace isolation

Installed **Codex CLI 0.178.0-alpha.5**. The fresh-home `--help` median was
16.8 ms against Pi's 146.4 ms; reused-home medians were 17.0 and 106.8 ms.
See the [20 runs per condition](runs/cli-frontdoor-macos.json). None opened a
session, loaded a Pi extension, or called a provider.

The [local transport preflight](cli-replay/README.md#codex-transport-preflight)
completed one scripted Responses turn. The full workspace-write fixture is
unscored: the runner could not apply Codex's inner sandbox. A subsequent
regular Terminal run read the fixture successfully, but the mock assumed an
edit tool the CLI no longer exposed. The corrected mock uses the tool registry
advertised by the client. The Terminal retest must retain workspace-write;
do not drop an approval or sandbox control to obtain a timing number.

**What to borrow:** [Codex's non-interactive workflow](https://developers.openai.com/codex/noninteractive)
has a machine-readable event stream and final-output controls. Pi already has
RPC and a structured-output helper; time first request and make fast failure
paths avoid loading the full SDK. After the Terminal retest, compare read,
edit and test correctness first, then timings and retries on all three frozen
fixtures. Do not compare unrelated payload sizes across wire protocols.

## Claude Code: read/edit/test with fixed task and model output

Installed **Claude Code 2.1.348**. The paired suite uses the same grader and
source files, an in-process scripted provider for Pi, and a same-machine
loopback streaming fixture for Claude. Startup, OS process exit and the
test subprocess are measured; fixture setup and independent grading are
excluded. The transport and configured tool sets are not identical. This
isolates observed CLI workflow cost, not model quality or production billing.

| Fixed task | Pi / Claude p50 process | Pi / Claude p50 to first tool request | Pi / Claude median result text |
| --- | ---: | ---: | ---: |
| Pagination | 439.1 / 149.7 ms | 366.5 / 74.1 ms | 652 / 809 B |
| String search | 439.5 / 149.5 ms | 366.3 / 73.7 ms | 674 / 829 B |
| Bounded read | 443.1 / 149.6 ms | 370.0 / 74.1 ms | 689 / 731 B |

Both passed **27/27**, nine alternating pairs per task. [Raw phase samples](runs/pi-claude-process-macos.json).
The gap is about **0.29 s before the first prescribed tool**, not in the
three-call sequence as a whole. One likely contributor is the fresh
Pi Node/extension environment; the exact cost of each module is not yet
isolated. Treat this fixed startup cost separately from long-running sessions.

The first local fix defers Pi SDK imports in `scripts/pi-exec.mjs` until a
session is needed, and schema support until schema validation is needed.
In 24 alternating A/B pairs, helper help output fell **193.50 → 20.02 ms**
and bad-argument validation **193.35 → 19.74 ms**, with exact stdout,
stderr, and exit status parity. These numbers do not change the upstream
`pi` startup figure or claim faster tools. A real local RPC fixture still
verified schema success and failure.

**What to borrow:** Claude's [documented hooks](https://code.claude.com/docs/en/hooks-guide)
separate deterministic actions from model decisions. Keep checks in local
scripts, then attack the measured startup phase before rewriting faster
Rust tools. In the bounded-read fixture Claude returns smaller read text,
while Pi sends an explicit next page offset. Shorten redundant wording only
if continuation and recovery remain clear. Do not hide missing lines.

## Antigravity: responsive visual QA and browser evidence

Installed **Antigravity App 2.41.1** and **Chrome 159.0.8154.59**. No matched
CLI entry score. [Antigravity browser docs](https://antigravity.google/docs/browser/)
distinguish the app's built-in browser from the Chrome DevTools browser
subagent used by other surfaces. No supported deterministic offline
Antigravity agent run was confirmed. Its browser score is unavailable, not
zero. No account, quota, or browser permissions were changed.

**What to borrow:** make the verification artifact reviewable, not just a
screenshot in the model context. Pi already has local dual-viewport capture
and exact pixel-difference evidence. Next compare a repair that requires
a layout fix and successful Escape/focus behavior, with the same independent
grader. See the [matched browser protocol](../docs/specs/browser-workflow-comparison.md).
Track approvals and browser calls separately from provider time.
Pi's local verifier now includes opt-in, allowlisted keyboard steps and
focus assertions. The Chromium calibration rejected both the broken
Escape variant and a mobile-only overflow, while the fixed control passed
at both widths. No keystrokes are recorded and no browser permission is added.

## Oh My Pi: a same-family control

Installed **OMP 19.7.0**. Fresh-home `--help` p50 was 13.5 ms. In the earlier
[edit recovery comparison](runs/edit-recovery-omp-2026-12-16.md), Pi emitted
less result text on the targeted stale-value fixtures, but OMP resolved an
ambiguous one-line edit that Pi deliberately rejected until a neighbor
anchor was supplied. OMP's responsiveness and recovery features are useful
comparators; removing Pi's fail-closed checks is not an optimization.

The [installed OMP replay adapter](cli-replay/omp.mjs) used the same three
frozen fixtures, test command and shared grader. All 15 attempts passed
(five per task). Median model-visible tool result text was **957 / 979 /
1,086 UTF-8 bytes** and process p50 was **2,302 / 2,295 / 2,305 ms**.
This was a separate batch, not a timed three-way head-to-head. OMP used
its exact-replacement edit mode and performed additional tool-free startup
requests on the scripted local endpoint; diagnose those before attributing
the roughly 2.3 seconds to tool execution. Run a fresh trial with
`node benchmark/cli-replay/omp.mjs /absolute/path/to/omp bugfix/t1`.

## What a full comparison must still measure

- A validated Codex workspace-write run, then repeated frozen fixtures and
  consistent permission accounting. The exact manual Terminal rerun is
  already staged.
- An authorized Antigravity browser repair on disposable local inputs, with
  the same oracle used for Pi. Report model, browser surface and any quota
  or approval wait; no inference prices are assumed.
- Matched real-model runs only where model, reasoning setting, budgets,
  instructions and access are comparable. If they are not, label the run a
  product-default workflow test. Only report provider tokens where the
  provider actually exposes them; report read/edit/test bytes separately.

## Follow-up: isolate what Pi loads before the first request

The same pinned host (Pi 1.10.0, Node 26.15.0, arm64 Mac) returned one
scripted response without executing tools. Network and writes outside the
scratch tree were blocked. Every trial verified the exact active tool list,
presence or absence of the gate command, and completion. Results below
are p50/p95 milliseconds across 15 rotated runs per arm after three warmups.
Every trial had a blank home; the second lane reused only Node compile cache,
not sessions or real user state.

| Startup arm | Fresh compile cache | Reused compile cache |
| --- | ---: | ---: |
| Pi host, no tools | 195.2 / 204.2 | 144.1 / 155.3 |
| Pi built-in tools | 195.1 / 204.0 | 144.4 / 148.1 |
| Native read/edit/bash wrappers | 253.2 / 267.9 | 200.4 / 210.6 |
| Native + permission gate | 368.5 / 429.0 | 314.5 / 327.6 |

The gate-registration arm adds about **114–115 ms** relative to native
wrappers alone; the wrappers add **56–58 ms** versus the built-ins. The
fresh bare host still spends **195 ms** before its first request, so
neither layer explains all of the Claude gap. A shared compile cache
recovers roughly **51–54 ms** here. This is a synthetic startup experiment,
not permission-check cost per call. The gate is not disabled outside the
offline comparison; preserving all checks is a requirement for any fix.

Run `node benchmark/cli-replay/startup-isolation.mjs 15`. See
[raw timings and CPU samples](runs/pi-startup-isolation-macos.json).
Antigravity stays unscored under the owner's offline-only constraint.
