# Core-tool mutation safety: task checklist

Status: scoped offline execution complete; evidence and known limits are below. No rollout or snapshot migration. [Spec and session evidence](../specs/2026-12-14-core-tool-mutation-safety-design.md) · [Plan](2026-12-14-core-tool-mutation-safety-plan.md) · [Phase guide](2026-12-14-core-tool-mutation-safety-phases.md). Check off a task only when its evidence is recorded. Approval to save this checklist is not approval to execute it.

| ID | Task | Depends on | Completion evidence |
|---|---|---|---|
| T01 | [x] Review the spec, confirm the `superbash` fallback decision, and approve the first implementation scope. | — | Explicit approval lists phases and allowed writes; no gate changes or paid runs. |
| T02 | [x] Preflight dependencies, preserve the worktree, and provision isolated binaries, workspace, and output paths. | T01 | Baseline revision, relevant diff, binary SHA-256s, Node/SDK versions, shell/profile settings, and verified scratch paths. No live file or daemon is used for fault injection. |
| T03 | [x] Capture a matched baseline for cold/warm latency, result bytes, and call counts. | T02 | Raw samples and exact-result checks for native and stock arms, including actual extension `piwrite` dispatch. Existing session observations remain labeled as earlier probes. |
| T04 | [x] Reproduce shell replay and UTF-8 framing defects with deterministic fixtures (MS-1, MS-5). | T02 | Pre-fix execution count, reply status, and bytes showing the defects; test distinguishes post-dispatch loss from startup failure. |
| T05 | [x] Reproduce edit replay and early queue release (MS-2, MS-3). | T02 | Pre-fix files and dispatch trace; a non-idempotent edit detects replay and an explicit barrier detects premature queue release. |
| T06 | [x] Reproduce absent write/write and write/edit serialization (MS-4). | T02 | Native and stock same-path event order and final bytes, plus a distinct-path control. |
| T07 | [x] Implement and verify dispatch-once and UTF-8 framing for `superbash` (MS-1, MS-5). | T03, T04 | One execution after reply loss, no automatic fallback, readable unknown-outcome error, intact UTF-8, and passing healthy-path, cancel, timeout, and large-output checks. Standalone CLI still works. |
| T08 | [x] Implement and verify `piedit` dispatch classification and queue ownership (MS-2, MS-3). | T03, T05 | An unsent startup failure can use one-shot once; an uncertain dispatch never does. Same-path edits stay blocked until the worker settles after abort or transport failure. Mutation validation and output parity pass. |
| T09 | [x] Implement and verify `piwrite` shared queue and settlement (MS-4). | T03, T06, T08 | Ordered write/write and write/edit bytes, no launch after queued abort, and no early queue release on in-flight abort or timeout. Distinct paths are not newly serialized; renderer and confinement checks pass. |
| T10 | [x] Correct active tool claims and payload measurement (MS-6). | T07–T09 | Docs distinguish live dispatch, historical benchmark arms, and read profiles; a non-ASCII case proves UTF-8 byte accounting; context-budget check passes. No silent snapshot update. |
| T11 | [x] Rerun the offline comparison and affected checks. | T03, T07–T10 | Validated raw post-fix samples, before/after latency and payload tables, no extra healthy-path calls or lost required output, and all scoped failures/skips explained. |
| T12 | [x] Deliver the implementation report for review. | T11 | Trace each spec requirement to its change, regression evidence, result, and known limitation; report untouched items and any slower paths. No commit or rollout unless authorized. |

## Updating the checklist

Record `pass`, `fail`, or `blocked` with the exact command, fixture, result, and evidence location. If a reproduction does not fail as expected, keep the task open and revise the diagnosis instead of patching to match the spec. If a gate, dependency, deployment, or permission change is necessary, stop that task and request a new scope decision. Scratch evidence may contain machine-specific paths; keep those out of tracked docs.

## Execution evidence

| Task / requirement | Result and evidence (artifact names in the isolated run's `artifacts/` directory) |
|---|---|
| T01–T02 | Pass. User approved the dispatch-once decision and offline scope. `preflight.txt`: `9cd9169a`, Darwin arm64, Node 24.3.0, stock Pi 1.10.0 and checkout SDK 1.5.2, copied release-binary SHA-256s, no tracked diff at entry, four uncommitted planning docs. Archived checkout, scratch HOME/TMPDIR, shell `/bin/zsh` in env, `LANG=C.UTF-8`; read and budget trials off unless explicitly exercised. The confinement driver's parent SDK preflight resolved inside scratch; no auto-link/install ran. |
| T03 | Pass for the representative five workloads below. `before-timing-matched.json` and `after-timing.json` hold raw rows, three untimed native warm primers per run, exact text and mutation-byte checks, and stock queue controls. `before-payload.json` and `before-projection.tap` are the original runtime arms using the same UTF-8 instrumentation as the candidate. |
| T04/T07, MS-1/MS-5 | Pass. `before-faults-v2.tap`: one lost-reply invocation wrote two markers (`--serve`, `--command`) and returned `replayed`; split progress and final returned `caf` plus two U+FFFD characters. Candidate writes one marker, returns unknown outcome, next distinct invocation starts and preserves the nonzero result. Missing executable gives an availability error and zero work. Exact `café` in both updates and final. `final-checks.tap` includes shell timeout, cancel, process-group, large-output and exit regressions. `standalone.json`: direct CLI `--command 'printf standalone'` succeeds. |
| T05/T08, MS-2/MS-3 | Pass. Lost and malformed replies produced `anchor++`, two executions before; candidate produces `anchor+`, one execution, and advises rereading. Valid duplicate-anchor rejection executed once and left original bytes. Proven unsent startup tried one one-shot, pre-abort submitted zero. Before, abort dispatched `anchor-second` while `anchor-first` was held; candidate waits for the reply (`anchor-second-first`) and, on invalid protocol, waits for confirmed exit even with termination artificially delayed. `before-faults-v2.tap`, `phase3-parity.tap`, `final-focused.tap`. |
| T06/T09, MS-4 | Pass. Before, the held first write allowed three write launches (including different-path control) before release; mixed write/edit dispatched the same-path edit early. Candidate launches only the first and the different-path control before release; final `second` in both cases. Both stock versions held their first write and ran only the distinct-path operation before release in the equivalent cases. Queued abort launches nothing; in-flight abort, injected child error, and a mock-clock 15 s deadline hold the slot until the worker closes. Renderer and confinement pass. |
| T10, MS-6 | Pass. Fixed dispatch/read profiles and historic write-arm labels. `café 雪` plus LF measures 10 UTF-8 bytes, not 7 UTF-16 code units. `--compare` exits 2: the snapshot predates UTF-8 units. No `--update` or snapshot rewrite. Context budget: 5,039 to 5,019 active-tool characters, 4,779 instruction characters unchanged, zero advertised skills. |
| T11–T12 | Offline comparison and review complete. `final-checks.tap`: 48 test entries passed, none skipped; latest focused assertions also passed (`final-focused.tap`). `git diff --check` passed. `tsc --noEmit --incremental false` reports the same existing two `superbash` result-type errors on HEAD and candidate (TS2322, TS2353; `before-typecheck.log`, `typecheck.log`). Full historical corpora, provider token counts, paid/model-driven benchmarks, and live comparisons were not run. No runtime change to `piread`, no permission-gate extension or `AGENTS.md` edits, no install, commit, push, or rollout. |

### Reproduction and measurement commands

Run inside the archived checkout, with `HOME` and `TMPDIR` in scratch and all four `PI_*_BIN` overrides pointing to test-local binaries. Commands below show repo-relative scripts; artifacts were redirected to scratch.

- Faults: `node --test tests/integration/native-mutation-safety.test.mjs` (run on original source before patching; use `--test-name-pattern='lost reply is not replayed'` with `PI_MUTATION_FAILURE_SAMPLES=20` for the matched failure sample).
- Suites: `node --test --test-concurrency=1 tests/integration/{native-mutation-safety,superbash-large-output,daemon-exit,daemon-process-group}.test.mjs tests/parity/{superbash-parity,piedit-parity,piread-parity,piread-hits,piread-compaction-walk}.test.mjs tests/extensions/piwrite-{renderer,confinement}.test.mjs tests/gate/final-tool-budget.test.mjs`.
- Timing: `node tests/tools/bench/mutation-safety-baseline.mjs <scratch-fixture-dir> <scratch-json> <stock-sdk-dist-index.js>`; 20 cold/fresh and 60 warm/repeated per row/arm, interleaved, nearest-rank p50/p95. Cold means fresh native daemon only, not OS cache or fresh Pi; write arms always perform fresh one-shot process launches, even in the repeated loop. Fixture setup and byte checks outside timing. Total 1,200 timed calls per run, no scripted retries or continuation calls in those samples.
- Payload: `node tests/tools/bench/model-visible-baseline.mjs --json <scratch-json>` and `--compare` as a separate invocation. Projection measured independently by the shell recovery test in `tests/gate/final-tool-budget.test.mjs`, with existing default and trial settings, no provider request sent.

### Healthy timings (before to after, p50/p95 ms)

| Workload | Native | Stock Pi 1.10.0 | Repo SDK 1.5.2 |
|---|---|---|---|
| Shell UTF-8 cold | 4.276/5.622 to 4.121/5.436 | 2.091/2.605 to 2.197/6.073 | 2.102/2.483 to 2.102/3.015 |
| Shell UTF-8 warm | 2.609/4.571 to 1.966/2.863 | 2.548/4.250 to 1.974/2.410 | 2.588/4.051 to 1.938/2.391 |
| Read corpus cold | 2.469/4.199 to 1.948/2.371 | 0.407/0.834 to 0.288/0.408 | 0.348/0.689 to 0.246/0.355 |
| Read corpus warm | 0.113/0.169 to 0.109/0.144 | 0.208/0.273 to 0.208/0.285 | 0.207/0.289 to 0.197/0.249 |
| Mid exact edit cold | 2.155/2.673 to 2.116/3.091 | 0.352/0.747 to 0.353/0.789 | 0.311/1.385 to 0.314/0.499 |
| Mid exact edit warm | 0.175/0.227 to 0.175/0.233 | 0.265/0.399 to 0.266/0.358 | 0.266/0.340 to 0.268/0.325 |
| 4 KiB write fresh | 2.099/3.141 to 2.071/2.996 | 0.162/0.344 to 0.136/0.224 | 0.139/0.244 to 0.129/0.203 |
| 4 KiB write repeated | 2.151/2.713 to 2.086/2.500 | 0.151/0.200 to 0.134/0.213 | 0.131/0.226 to 0.120/0.169 |
| 1 MiB write fresh | 3.187/5.700 to 2.933/4.925 | 1.232/2.240 to 0.991/1.754 | 1.268/4.221 to 1.056/3.281 |
| 1 MiB write repeated | 3.442/6.943 to 3.357/7.012 | 1.285/3.177 to 1.060/3.371 | 1.204/4.709 to 0.986/3.364 |

Exact direct text sizes matched all three arms and both runs: shell 10 B, read 2,499 B, edit 43 B, write 28 B at both sizes. Native writes remain slower than either stock arm. Cold edit p95 and repeated 1 MiB write p95 were higher in the candidate; the stock controls also move between runs, so these are observations, not attributed regressions or speedups.

### Text and execution work

- 23 pre-gate cases: native 28,908 B, same-version stock 273,109 B, unchanged before/after for every row (fixture paths normalized). Use these as fixture measurements, not token savings. All expected diagnostic-retention assertions held. For the projected native recovery fixtures, direct and projected sizes matched before/after: 120 lines of source output yielded 1,126 B / 40 lines; 2,200 with exit 9 yielded 1,117 B / 40 lines, with the diagnostic and one recovery pointer retained in both budget profiles. Raw spilled bytes verified exactly with one explicit recovery read, not command replay. The read compaction walk separately verified the omitted target with a continuation request; that is not a retry.
- Forced shell reply loss (`before-loss-samples.tap`, `after-loss-samples.tap`): 20 calls per run, p50/p95 66.310/185.636 to 33.485/38.346 ms. Internal launches and marker writes both fell from 40 to 20; zero scripted caller retries, one later distinct invocation per run. Caller fixture text went from 8 B (`replayed`) to 93 B (unknown-outcome diagnostic with the harness's `ERROR: ` prefix). This is test-worker latency, not a production recovery benchmark, and there is no equivalent stock daemon-failure arm.
