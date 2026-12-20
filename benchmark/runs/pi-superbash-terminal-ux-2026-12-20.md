# Superbash terminal context and failure receipts

The performance investigation is committed separately as `df28df8`. Its
[Fast Anything profile and startup baseline](pi-fast-terminal-investigation-2026-12-20.md)
remain unchanged. This change fixes the reproduced terminal presentation.
It makes no execution speedup claim and does not update benchmark charts.

## Reproduction and behavior

A local scripted provider printed the sanitized failed-test summaries and React
stack text. A temporary Git fixture supplied the compound command's final exit
0. It did not run the source project's tests or access that project. The normal
installed `bin/pi` entry point, isolated profiles and Superbash binary were used.
All IP networking was denied. The disposable tmux server allowed Unix sockets
for its own connection and never accessed an existing session.

Before editing the renderer, all three new regression tests failed. Interactive
captures at both widths reproduced the missing test-failure warning and lost
job metadata on long status output. The renderer previously put metadata inside
the built-in five-visual-line tail. A wrapped trace displaced the metadata.

The result now keeps job state, elapsed time and command outside the output tail.
Changed running output gets a `New output` cue. Quiet jobs retain `No output yet`,
and unchanged polls retain `No new output`. Each tool row keeps its own elapsed
snapshot. Finished jobs use their actual end time. Final shell exit codes are
shown when available, including exit 7 in the failure fixture.

A successful enclosing shell with explicit `Test Files N failed` or `Tests N
failed` output gets a separate warning. This describes the output, including a
log read, and does not infer that the shell itself failed or that tests passed.
No model/RPC payload or exit status is altered.

Collapsed command labels shorten only numeric Superbash recovery/native log
filenames in recognized temporary directories. Project paths, other filenames
and suffixes such as `.log.bak` stay intact. Ctrl+O restores the complete command
and exact recovery path. Executable arguments are unchanged. The compound
command occupied 5 to 3 rows at 60 columns and 3 to 2 rows at 120 columns.

The public renderer still produces one row per tool invocation. It cannot merge
prior tool calls through the supported rendering contract. Existing running-poll
output suppression is preserved. Repeated successful final bodies can render as
`No new output`, while expansion retains the original body. Failed and cancelled
results retain their diagnostics. General Thinking/Working output is unchanged.

## Terminal excerpts

These are shortened excerpts from the saved 60-column pane captures. Full
commands and expanded views are in the evidence directory.

Before the compound command showed conflicting signals without clarification.

```text
superbash sleep 0.2; rg ... /private/tmp/.../superbash-recovery-123-456.log ...
2:Test Files 1 failed | 1 passed (2)
3:Tests 3 failed | 3 passed (6)
Exit 0 · Took 0.3s
```

After the command uses less space and both signals remain explicit.

```text
superbash sleep 0.2; rg ... …/superbash-recovery-123-456.log ...
2:Test Files 1 failed | 1 passed (2)
3:Tests 3 failed | 3 passed (6)
Exit 0 · Took 0.3s
Test failures reported in output
```

Before a long failed job status lost its identity above the collapsed tail.

```text
superbash job status
... (38 earlier lines, ctrl+o to expand)
CHANGED_DIAGNOSTIC
FINAL_FAILURE_DIAGNOSTIC
Command exited with code 7
```

After the metadata remains visible, including on repeated failure polls.

```text
superbash job status
Failed · 1.8s · Exit 7
$ sh react-fixture.sh
... (36 earlier lines, ctrl+o to expand)
CHANGED_DIAGNOSTIC
FINAL_FAILURE_DIAGNOSTIC
Command exited with code 7
```

Consecutive unchanged and changed snapshots are distinct.

```text
Running · 0.6s
$ sh react-fixture.sh
No new output

Running · 1.4s · New output
$ sh react-fixture.sh
... diagnostic tail ...
CHANGED_DIAGNOSTIC
```

The saved per-poll files contain the full diagnostic tail and actual clocks.

## Matched latency check

The final renderer used 20 alternating baseline/candidate pairs after two
warmups per arm at 120 columns. Both used the same Node 24.23.0, Pi 1.10.0,
installed CLI, 200 ms shell fixture, configuration, provider and shared temporary
cache on macOS 26.4.1. A temporary baseline tree copied the unmodified Superbash
entry from `df28df8` and linked unchanged resources to the current checkout.
No shared source was switched between runs. All 40 measured turns passed.
Active tools, registered tool descriptions and complete parameter schemas
matched across all measured and warmup runs.

| Phase | Baseline median / p95 ms | Candidate median / p95 ms | Within-pair candidate minus baseline median / p95 ms |
| --- | ---: | ---: | ---: |
| Launch to first frame | 294.38 / 299.13 | 292.19 / 296.65 | -2.41 / 12.46 |
| Launch to usable prompt | 423.53 / 430.60 | 421.81 / 426.34 | -1.72 / 10.11 |
| Enter to first visible output | 54.94 / 55.58 | 54.89 / 56.49 | -0.15 / 1.90 |
| Enter to verified completion | 262.53 / 266.22 | 263.14 / 266.84 | +0.83 / 9.00 |

The paired median uncertainty intervals include zero for all four phases.
There is no demonstrated latency improvement or repeatable regression. The
completion p95 is 0.62 ms higher and the first-output p95 is 0.91 ms higher in
this batch. These small changes do not establish a win.
The earlier 20-pair UI sanity batch is retained separately and is excluded from
this table. The original Fast Anything performance experiment is also separate.

## Verification and limits

All 36 terminal scenario runs passed across direct/tmux launch and 60/120
columns. They cover quick/slow success, visible streaming before completion,
foreground exit 7, background run/status/cancel, stable finished clocks, long
wrapped traces, identical/changed/quiet polls, repeated final failures,
contradictory shell/test signals and actual Ctrl+O expansion. tmux assertions
capture each transient poll before the next tool call. The full direct PTY run
also passes. Geometry-specific status visibility is asserted against tmux's
rendered pane and against the actual Pi renderer in the regression tests.

All 55 Node tests in the combined Superbash extension/environment/parity command
passed, including the parity runner's 63 checks. The three large-output checks
passed, including peak RSS. Its RSS assertion initially skipped under the nested
sandbox, then passed when rerun with `/usr/bin/time` available outside that
sandbox. TypeScript and whitespace checks passed. Rendering tests verify that
input result objects remain unchanged. Eighteen final model-result comparisons
across both widths match after normalizing only job UUIDs and fixture commit IDs.
Raw receipts preserve intermediate streaming snapshots, which vary with scheduling.

Permissions, cancellation handling, raw output recovery, model-facing data and
Pi core were preserved. No additional live provider, model or network request
was made. No source-project files were accessed. Physical terminal emulator
latency, cold OS caches, existing tmux sessions and remote providers were not
measured. The matched latency batch did not sample CPU or RSS. The earlier
instrumented SDK profile and large-output RSS check cover different workloads.
The full repository test suite was not run for this scoped renderer change.

Reproduce the interactive matrix with Node 24.23.0 first on PATH.

```sh
/usr/bin/python3 benchmark/pi-interactive-terminal-smoke.py --ux
/usr/bin/python3 benchmark/pi-interactive-terminal-smoke.py --tmux --ux
node --test tests/extensions/superbash-*.test.mjs tests/unit/superbash-env.test.mjs tests/parity/superbash-parity.test.mjs
node --test tests/integration/superbash-large-output.test.mjs
npm run typecheck
```

[Evidence directory](pi-superbash-terminal-ux-2026-12-20/) contains pane captures,
expanded output, raw model receipts, failing-before tests, final checks and the
[final matched samples and exact driver](pi-superbash-terminal-ux-2026-12-20/latency.json).
