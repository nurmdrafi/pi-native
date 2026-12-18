# Core-tool mutation safety

Status: implemented and verified in the approved offline scope in `83ca5d0`; see the task checklist for results and known limits. The extension no longer automatically falls back to `superbash` one-shot execution; the standalone CLI remains supported.

[Implementation plan](../plans/2026-12-14-core-tool-mutation-safety-plan.md) · [Task checklist](../plans/2026-12-14-core-tool-mutation-safety-tasks.md) · [Phase-by-phase implementation guide](../plans/2026-12-14-core-tool-mutation-safety-phases.md).

## Goal and boundaries

A shell or edit tool call must not silently execute twice. Mutations of the same file within a Pi process must follow the stock Pi mutation queue, including when a caller cancels. Report an unknown outcome when evidence cannot establish whether a dispatched operation ran. A cancellation is not a rollback.

Preserve tool schemas, successful result shapes, normal tool-level errors, confinement, and permission-gate behavior. No readiness handshake, write atomicity or transactional protocol, daemon redesign, gate maintenance, global instruction changes, model calls, installs, or publishing. Leave the `piread` read-only dispatch ladder, optional budget trials, and literal `hits` compatibility unchanged. A follow-up within this plan fixes shell response decoding and incorrect documentation; it does not change output caps.

## Required behavior

- **MS-1 — Shell dispatch.** `superbash` submits each invocation to the daemon once. A daemon that cannot be started yields an explicit native availability error. If submission may have reached the daemon but the reply is missing or invalid, report `outcome unknown` and advise checking effects before any retry. Do not replay on the native one-shot or built-in path. A subsequent, distinct invocation may lazily start a new daemon. Preserve timeout, nonzero-exit, streaming, and daemon process-group cancellation behavior. If the daemon dies, do not claim a shell or its descendants stopped unless that is known. The standalone one-shot CLI remains supported.
- **MS-2 — Edit dispatch.** Keep native one-shot fallback only when the client can prove no request was sent, such as a child process spawn failure before submission. A failed pipe write or missing acknowledgement is not proof of non-delivery. After possible dispatch, use the same unknown-outcome behavior as shell, with a reread remedy rather than replay. A complete, valid operation error is not a transport error and is never retried.
- **MS-3 — Edit cancellation and queue.** Reject a pre-aborted edit without dispatch. Once submitted, retain its queue slot through a valid final reply or confirmed worker exit. An abort must not just delete the pending entry and release the lock. On a broken protocol connection, tear down the worker and wait for its exit before releasing the affected slot. Report cancellation to the caller after settlement; neither cancellation nor teardown promises that file contents are unchanged.
- **MS-4 — Write serialization.** Put `piwrite` under the same SDK `withFileMutationQueue` used by `piedit` and stock Pi within a tool session. A queued abort does not spawn. If cancellation occurs during a write, let the existing operation settle before releasing the queue, then report cancellation. Keep the existing execution deadline, but let timeout/termination settle the child before releasing the slot. Preserve streamed stdin and existing path checks. No new lock across distinct paths or across processes.
- **MS-5 — Shell response bytes.** Decode daemon stdout across chunk boundaries and parse complete frames. Preserve exact UTF-8 in updates and final output for valid input, with no duplication or added model-visible status on successful calls. The standalone CLI output contract is unchanged.
- **MS-6 — Claims and measurement.** Describe the actual fallback and read-budget behavior. Distinguish the active one-shot write from the unused serve arm. Measure UTF-8 bytes rather than JS string length; distinguish pre-gate text, model-projected text, and provider tokens. Do not infer savings from character counts or competitor documentation.

## Pre-implementation session evidence (2026-12-14)

Source findings, not yet fault-injected: `extensions/superbash/index.ts:281` decodes chunks independently and `:510` retries on transport loss; `extensions/piedit/index.ts:347` rejects the pending edit on abort while `rust-tools/piedit/src/pipeline.rs:702` writes before rendering the result; `extensions/piwrite/index.ts:217` uses no mutation queue while both installed stock implementations do. `tests/parity/piread-hits.test.mjs:95` intentionally treats string null-like selectors as absent. `rust-tools/piread/src/bounds.gen.rs:5` distinguishes the 40-line / 2,048-byte optional broad profile from the default 100-line / 8,192-byte compacted window.

Fresh offline probe at checkout `0e2618f` with local worktree changes, Darwin arm64, Node 24.3.0, installed binaries, stock Pi 1.10.0 and repo SDK 1.5.2. Direct tool execution, interleaved, exact successful result text checked on every sample. No gate, provider, Pi startup, or filesystem cold-cache measurement. Cold means a fresh native daemon; stock is sampled in the same already-running process. Numbers are p50 / p95 milliseconds.

| Fixture and phase | n per arm | Native | Stock Pi 1.10.0 | Stock Pi 1.5.2 |
|---|---:|---:|---:|---:|
| 169 B read, cold | 20 | 1.946 / 2.435 | 0.272 / 0.328 | 0.255 / 0.298 |
| 169 B read, warm | 60 | 0.110 / 0.192 | 0.200 / 0.296 | 0.200 / 0.295 |
| 8 B `printf`, cold | 20 | 3.835 / 4.390 | 1.938 / 2.063 | 1.901 / 2.012 |
| 8 B `printf`, warm | 60 | 1.899 / 2.208 | 1.868 / 2.135 | 1.870 / 2.110 |

- Read output and extra calls: `tests/fixtures/bench/read-corpus.txt` returned 2,499 B in both arms without compaction, disproving the initial assumption that the 2 KiB profile was active. For `tests/parity/piread-compaction-walk.test.mjs:91`, stock returned 6,281 B; native returned 3,993 B and omitted lines 65–118. The targeted follow-up returned 109 B and the exact line. That fixture needed two native calls vs one for stock when starting with a whole-file request. This describes deterministic retrieval, not when a model would make that call.
- Historical only: [4 KiB write results](../../benchmark/piwrite/results/summary-2026-11-05-rawframe3.md#4kb) report stock 0.283 ms, native one-shot 6.262 ms, and native serve 0.136 ms p50. The extension does not use serve. The raw CLI arm is not a current extension latency measurement. No current edit or write latency was measured.
- `node scripts/context-budget.mjs` passed: 4,779/5,300 global instruction characters and 5,039/6,700 active-tool characters, with zero advertised skills. These are character budgets, not token counts or latency estimates. The existing comparator uses JS string length for `bytes` and calls `execute` before gate hooks (`tests/tools/bench/model-visible-baseline.mjs:83`, `:212`).
- Documented only: [Cursor](https://cursor.com/blog/agent-best-practices) describes terminal execution, editing, grep, and semantic codebase search; semantic search is outside these four tools. [Codex](https://developers.openai.com/codex/noninteractive) exposes command and file-change JSONL events. [Antigravity](https://antigravity.google/docs/agent-settings/) documents terminal commands, file changes, and permission/sandbox options. Cursor's old Agent Tools URL redirected to Grok Build and was not treated as Cursor evidence. None of these products was run. Output semantics, timings, and retry rates are unknown; model, permissions, and environment must be controlled before attributing any difference to a tool.

No fault-injection or mutating fixture run was made during the audit. Existing worktree edits were preserved. Public documentation was read without secrets or paid search.

## Acceptance and rollback

Record failing-before and passing-after cases for the verified defects, with exact side-effect counts, file bytes, and tool outcomes. Require no replay after possible dispatch, no premature mutation-queue release, exact UTF-8 in successful shell replies, no extra healthy-path execution or recovery calls, and preservation of required fixture anchors and diagnostics. Intentional changes to startup failure handling must be asserted, not hidden by removing old cases. Report cold/warm latency and byte changes even when worse. Revert individually reviewed code changes if needed; never restore the known unsafe retry path as an automatic recovery procedure. The plan defines evidence and verification steps; the spec requires review before implementation.
