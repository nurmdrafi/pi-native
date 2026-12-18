# Core-tool mutation safety: phase-by-phase implementation guide

Status: phases 0–6 complete for the approved offline scope in `83ca5d0`. This guide preserves the run order and exit criteria; the task checklist records the results and known limits. It does not authorize a rollout or another run. [Spec](../specs/2026-12-14-core-tool-mutation-safety-design.md) · [Plan](2026-12-14-core-tool-mutation-safety-plan.md) · [Task checklist](2026-12-14-core-tool-mutation-safety-tasks.md).

## Phase 0 — Review and isolate (T01–T02)

- **Enter:** Written scope is approved. Confirm that an unavailable `superbash` daemon may now fail visibly instead of automatically dispatching one-shot.
- **Do:** Capture the current revision and relevant diff. Validate the SDK and Node paths and how each test resolves its repo root. Use isolated fixture paths, test-local `PI_*_BIN` overrides, and explicit scratch artifact paths. Preserve user edits and do not replace installed binaries. Run benchmark writers only in an isolated checkout or with verified output destinations.
- **Exit:** Each proposed driver has an identified binary, fixture, time bound, output location, and reason for use. If preflight finds missing software, unsafe path resolution, or shared live fixtures, stop rather than work around it silently.

## Phase 1 — Measure and reproduce without changing tool behavior (T03–T06)

- **Enter:** Phase 0 checks pass. Fixture and measurement writes are in the approved scope.
- **Do:** Collect the matched timings and payload/call counts in the plan. Then add focused fixtures that prove replay, framing loss, or premature release. Separate `not submitted`, `possibly submitted`, and `valid final result`. For concurrency, wait for a fixture signal before aborting or submitting the second call. Keep shell commands local and harmless; count side effects by writing a marker only in scratch.
- **Exit:** Record exact failing assertions and their healthy controls, plus baseline measurement metadata. No runtime patch starts for a defect that did not reproduce until the diagnosis and acceptance case are revised. Baseline success counts, diagnostics, fixture checks, and original observed timings remain visible.

## Phase 2 — Make shell dispatch single-attempt (T07; MS-1, MS-5)

- **Change:** `extensions/superbash/index.ts`. Remove the extension's automatic one-shot dispatch. Return an availability error for a known pre-submission failure, and `outcome unknown` after possible dispatch without a valid final reply. Preserve the standalone native CLI and the daemon's cancellation path. Make daemon stdout decoding incremental and parse complete UTF-8 frames before accepting a result. Keep dispatch safety and framing as independently verified changes.
- **Check:** Run `tests/parity/superbash-parity.test.mjs`, `tests/integration/superbash-large-output.test.mjs`, and the relevant daemon integration checks in isolation. Inspect attempt counts as well as the result text. Inject a split character into both an update and a final reply. A later invocation must recover by starting a healthy daemon, not by replaying the prior command.
- **Exit / stop:** Zero duplicate executions in fault fixtures, exact UTF-8, unchanged nonzero/timeout behavior and diagnostic recovery. If safe settlement needs a protocol change or a native runner redesign, pause for design review.

## Phase 3 — Retain the edit lock through settlement (T08; MS-2, MS-3)

- **Change:** `extensions/piedit/index.ts`. Distinguish definitely-unsent failure from possibly-dispatched failure at the submission boundary. Reserve one-shot for the former. Keep pending/queue ownership through an authoritative reply or confirmed worker exit, including valid replies arriving after cancellation. Leave the Rust matching and rendering pipeline unchanged.
- **Check:** Run focused lost-reply and cancellation tests plus `tests/parity/piedit-parity.test.mjs`. Assert exact file bytes, dispatch counts, and lock ordering. Cover both a valid reply that arrives before stream closure and a worker exit with no authoritative result.
- **Exit / stop:** No replay after possible dispatch; known-unsent startup fallback still works when a worker can run it; cancellation does not release a live edit's lock. If a worker can no longer be settled safely with the existing lifecycle, report the blocker rather than returning an early success or abort.

## Phase 4 — Serialize write with edit (T09; MS-4)

- **Change:** `extensions/piwrite/index.ts`. Reuse the SDK queue around the resolved file path, with cancellation checks before dispatch and a settlement barrier for the existing child lifecycle. Keep timeout, raw stdin, renderer, and confinement behavior.
- **Check:** Run same-path write/write and write/edit cases against stock and native, a distinct-path control, and the relevant renderer and confinement checks. Confirm the confinement runner's preflight cannot write outside the approved sandbox before invoking it. A timeout or early pipe error must not make same-path work start while the prior worker can still write.
- **Exit / stop:** The queue orders same-path work and does not add distinct-path locking. Cancellation does not imply rollback or a full successful write. No new capability to bypass existing path or approval rules.

## Phase 5 — Align claims and rerun the comparison (T10–T11; MS-6)

- **Change:** Correct dispatch descriptions and performance documentation. Update byte measurement with a fixture that distinguishes bytes from JS string length. Do not alter caps, gate code, or historical research results; explain any incompatible snapshot units rather than blindly refreshing them.
- **Check:** Run the existing context-budget check and the scoped parity, integration, renderer, and bench checks. Interleave stock/native timings on the same workloads with recorded versions and profile settings. Compare direct result text and text projected after existing hooks as separate measurements. Record execution attempts, caller retries, and intentional follow-ups separately.
- **Exit / stop:** Exact outcomes and required diagnostics/anchors hold. No additional healthy-path execution or recovery calls. Baseline and candidate have comparable workloads, verified exact results, and explicit evidence for any slower or larger output. If a timing difference is noisy, report it as inconclusive; do not promote it to a performance claim.

## Phase 6 — Review the implementation output (T12)

- **Do:** Inspect the full scoped diff and worktree status. Report requirements and task IDs completed, failing-before/passing-after commands and evidence, current p50/p95 and byte/count deltas, and all remaining unknowns. Include skipped checks and reasons. Do not turn deterministic fixture behavior into a claim about model decisions or competitor reliability.
- **Exit:** The user can review each phase from its recorded evidence. Any commit, push, rollout, or later phase outside the agreed scope needs its own applicable approval. If rollback is warranted, propose it against the isolated changes; do not restore automatic replay as a recovery policy or overwrite unrelated work.
