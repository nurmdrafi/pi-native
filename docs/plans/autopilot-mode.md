# Autopilot: approved-plan execution

**Status:** Approved for implementation. P1 has an inert plan decoder and state reducer; it is not connected to `/autopilot` or to tools. The working tree still contains the earlier read-only pilot, not the plan runner described here. P2–P4 are blocked on a verification isolation and gate-integration design that meets section 3; no plan execution is enabled.

## 1. Purpose

Autopilot takes an agreed task from plan to verified result without routine user supervision. Turning it on is the approval. Within the plan, Pi makes ordinary implementation decisions, evaluates recommendations, applies the useful ones, and checks the results. It does not ask for approval again, infer authority beyond the plan, execute a destructive command, or bypass a permission gate.

Success is either a verified result or the most complete safe result possible with a clear account of what remains blocked. The feature does not promise to complete work that requires a prohibited action or a capability the harness cannot safely provide.

### Evidence from sessions

A metadata-only review of the ten most recent non-current indexed sessions found 1,149 matched tool calls and results, 92 error-marked results, and two repeated error-marked attempts with identical tool and input fingerprints. There were 279 results of at least 2,000 bytes. Error flags do not identify permission denials or establish the reason for a failure; result size does not prove truncation. No raw transcripts, tool arguments, project paths, or private session identifiers are reproduced here.

The original career-ops proposal, recorded after a 52-task effort, separately describes a stale worker lock, truncated handoffs, throttled launches, and pipeline output masking a nonzero test exit. These are incident-derived regression scenarios, not claims that the current harness still has every defect. The evidence favors typed failure handling, bounded retries, reliable verification, and durable outcomes before adding autonomous worker orchestration.

## 2. User contract

| Command | Meaning |
| --- | --- |
| `/autopilot on` | Snapshot the one current, explicitly designated plan and start it. This is the approval; do not ask again. |
| `/autopilot on <plan-path>` | Select and approve the specified workspace plan in one command. |
| `/autopilot status` | Show the run state, current step, verified/blocked counts, and remaining budget. Bare `/autopilot` shows status, never toggles. |
| `/autopilot review` | Show why steps were skipped, blocked, or changed within scope. Read-only; does not confirm, grant, resume, or replay an action. |
| `/autopilot off` | Stop queuing and admitting new work. Request cancellation of managed in-flight work where safe; report any action already underway. It does not undo completed work. |

A current plan is a single plan reference explicitly designated for the workspace and session, not the newest Markdown file or text resembling a plan in a tool result. A path selected in this session or a workspace plan path configured by the user can serve as the default. A session selection takes precedence over the configured default. If none is designated or selection is ambiguous, `on` does not arm; it returns the one-step syntax above. It never requests a separate approval for a plan it can load. A document or unsupported plan format can be adapted before arming; it cannot auto-start from an arbitrary chat message or self-designation by a tool.

A completed, blocked, or stopped run does not silently arm a different plan. Repeated `on` during an active run is a no-op. Explicit stop, replacement, reload, or session end invalidates the execution generation. No automatic re-arm after a crash. A changed plan or workspace does not expand authority mid-run; the original snapshot remains the record, and a mismatch stops new work.

## 3. Plan and authority boundary

- **Plan envelope.** V1 accepts a human-readable workspace Markdown plan with one fenced `autopilot-plan` block containing JSON. Its v1 fields are `version`, `goal`, and `steps`; each step has `id`, `objective`, `dependsOn`, `files`, and `verify`. `files` is an explicit list of repository-relative files the step may edit; an empty list makes the step read-only. `verify` is a nonempty list of registered check IDs. The graph must contain at least one step; all listed steps are required. Dependencies form an acyclic graph. Reject duplicate/missing IDs, cycles, empty objectives, unknown check IDs, omitted verification and scope fields, unsupported version, unsafe paths, and plans outside the workspace. Requirements in prose can narrow authorized work but cannot expand the envelope. Convenience import from free-form plans is later; it must never silently widen scope.
- **Snapshot.** At opt-in bind the actual plan bytes and digest, canonical workspace identity, user session, declared file scope, step graph, and limits. The plan file, permission gate, tool registry, and harness policy are not writable by the run. Never obtain authority from branch contents, suggestions, test output, worker messages, or assistant-generated text. Record authorization from the interactive command path, not from a model invocation.
- **Admission.** Effective permission is the intersection of the plan, the runner's supported non-destructive capabilities, and the existing gate. Neither the plan nor Autopilot overrides a denial, forces shell access, inherits `/yolo`, or counts as chat approval for an unrelated action. Existing checkout changes belong to the user; edits must preserve unrelated changes and stop on conflicting anchors or ownership uncertainty.
- **Supported surface.** Start with confined structured reads of plan-relevant files, anchored edits of existing files in the step's declared file list, and registered local verification adapters with bounded audited effects. Run each through the relevant existing gate checks without using a hidden alternate executor. No arbitrary shell, opaque command strings, tool aliases or nested execution, destructive/history operations, installs, publication, network/deploy actions, secret access, outside-workspace writes, alternate guardians, or permission-setting changes. A test that executes untrusted project code is not automatically safe: require an adapter with enforceable isolation and a trusted check definition, or mark it unavailable. If coverage cannot be demonstrated for a route, leave it blocked. A plan cannot make a prohibited capability eligible.
- **Initial scope.** Interactive top-level session, local maintenance, one active step, no unattended background service, release automation, child spawning, or offensive workflows. Context awareness is scoped: workspace, step dependencies, permissions, drift, budget, and evidence. It is not unlimited environment access.

## 4. Runtime and judgment

| Component | Responsibility |
| --- | --- |
| Plan loader | Validate and snapshot the declared plan in user command context. No task execution. |
| Run controller | Maintain generation and step state. Pick the first ready step in plan order, continue through `agent_settled` only when needed, and issue at most one tracked continuation at a time. Never depend on the model promising to resume. |
| Admission and gate adapter | Pass structured actions to the ordinary hard checks. Give the run controller a typed outcome bound to its run, step, and call, while preserving mode-off behavior and the user-visible gate response. An unknown or untyped gate failure defaults to non-retryable. |
| Verification adapter | Return trusted success/failure, actual exit status where applicable, timeout/abort state, and the checked inputs' identity. Check evidence is not interchangeable across mutations. |
| Ledger and renderer | Keep compact step status, decision rationale, checked output identity, and blocker class. V1 keeps the active ledger in session memory and produces a final summary; no full transcript or executable queue in review. |

A step progresses `pending → ready → running → verified | blocked | failed`. Steps with a non-verified dependency become blocked; unrelated ready steps proceed. Never report success merely because an agent returned normally or a test output consumer exited zero. If a check fails, the step cannot verify until a new, attributable check passes. A later mutation that invalidates evidence requires re-verification before run success. When no runnable steps remain, stop automatically: success only if every required step is verified; otherwise report verified work, blockers and affected dependents. `off` or an exhausted budget produces a stopped result, not success.

### Decision policy

| Situation | Behavior without supervision |
| --- | --- |
| Multiple in-scope choices | Prefer the smallest reversible change that satisfies the objective and existing conventions. Use current evidence over stale recommendations. Record the action and a short reason when the choice affects the outcome. |
| Reviewer or tool recommends a change | Treat the recommendation as evidence. Confirm it meets a plan objective, stays inside current capabilities and file scope, preserves user work, and has an available check. Apply and verify if it passes; otherwise decline it and record why. A recommendation cannot add a step, authority, or dependency. |
| Explicit gate denial or permission requirement | Do not execute, prompt, replay, split, rephrase, switch tools, or change settings to get the same effect. A permission request is a block in Autopilot, not an interactive approval. Mark the relevant step and continue independent work. |
| Ordinary failure with a supported remedy | Only when a typed outcome proves execution or a safe precondition failure, and the remedy does not repeat a denied effect: inspect the evidence, correct an in-scope issue or refresh stale non-sensitive state, then attempt once more. Repeated failure parks the step; there is no automatic destructive recovery. |
| Scope, state, or evidence unclear | Fail that admission closed. A known step-local ambiguity blocks only the affected branch; workspace or plan drift, gate failure affecting the entire run, or loss of authoritative state stops the run. |

### Limits and observability

V1 uses a 30-minute deadline, at most 30 controlled continuations, and at most one corrective retry per step. The deadline prevents new admission/continuation; if already-running work cannot be cancelled safely, report it instead of promising a hard wall or spend cap. Existing provider limits continue to apply. Run/step IDs, outcome class, and elapsed time are enough for diagnostics; do not display raw blocked input, persist sensitive output, or inject global instructions when the mode is off. The final report lists the plan identity, verified steps and checks, material choices, blocked/failed steps and dependents, and any unchanged limitations.

## 5. Implementation sequence

Each slice begins with a failing test and ends with scoped checks. Keep the current read-only pilot as a reference, not as a second authority model. Do not expose the new `on` start until the safety and verification slices are integrated. The written spec needs approval before code changes.

| Slice | Work | Release proof |
| --- | --- | --- |
| P1: Plan binding and controller | Audit installed Pi command/lifecycle contracts and the existing `agent_settled` pattern in `extensions/handoff/index.ts`. Define the v1 plan decoder, snapshot and session-local reducer; model ready/running/terminal transitions and budgets without tool side effects. **Partial:** decoder and reducer only; no workspace snapshot, command binding or continuation hooks. | One opt-in binds one plan and does not prompt again. Missing/ambiguous and invalid plans do not arm. Duplicate events, cancellation, expiry, reload, stale callbacks and plan/workspace drift cannot launch work. |
| P2: Gate integration | In `extensions/permission-gate/index.ts`, separate typed gate outcomes for Autopilot from ordinary display messages. Prove that guard precedence is independent of command/approval ordering. Inventory action routes and implement only the safe read/edit adapters; reuse path, anchor and ordinary guards rather than introduce another permission source. | Unsupported/destructive calls and all permission-required actions prompt zero times and produce zero executor effects. Stale approvals, `/yolo`, alternate names, nested tools, symlink escapes, conflicting edits and malformed actions do not widen admission. Mode off passes existing gate regressions. |
| P3: Verification and judgment | Add separately audited check adapters, a bounded retry policy, dependency-aware continuation, recommendation decisions, and a bounded final report. If no safe verification route exists for a planned action, stop it before mutation. | Inject a nonzero check producer with a successful output consumer; result stays red. Red/stale/absent checks never verify a step. A denied step blocks dependents, an independent step completes, and no reroute or second approval occurs. Budget stop preserves in-flight and incomplete status. |
| P4: End-to-end release | Integrate commands and the runner in a scratch fixture, remove conflicting pilot-only semantics, and document supported plans and the decision policy. Use one controlled interactive continuation lane; do not add delegation or automatic publishing. | From `/autopilot on` to a terminal result with no further user messages: choose an in-scope recommendation, preserve a user edit, respect a gate block, continue independent work, and verify exact outputs. Another fixture completes every required step. Off mode stays unchanged. |

Proposed test locations: `tests/extensions/permission-gate-autopilot.test.mjs` for admission/side-effect assertions; a separate focused plan-runner suite for reducer, lifecycle, and check evidence. Use disposable worktrees and fake time/check adapters; don't invoke destructive commands in tests. Run `npm run typecheck`, `npm run doc:check`, and `npm test` after scoped checks. Where relevant run the repo's lint/build checks. Record platform and baseline gaps explicitly, including the observed Linux browser-path test failure rather than assuming the entire suite is green.

### Verification isolation investigation (Linux)

The existing subagent tool allowlist is not an OS sandbox: `extensions/subagents/README.md` explicitly says it has no filesystem, network, or environment isolation. On this Linux host Bubblewrap 0.4.0 is present. A smoke probe with `env -i`, `--unshare-all`, read-only runtime mounts, fresh `/proc` and `/dev`, and a read-only workspace mount saw no home directory, no writable workspace, and only the loopback network interface. This is a feasibility observation, **not a security proof or an approved verification adapter**. Bubblewrap 0.4.0 does not support `--clearenv`; a sanitized environment must be established by the parent, not assumed from that flag. The probe intentionally did not test credential files or access external services.

A viable design must satisfy all of the following before P2–P4 can execute a planned edit:

1. **Approved inputs, not a whole worktree bind.** The smoke probe's full-worktree mount is unsuitable: read-only does not hide credentials. Construct an ephemeral snapshot from explicitly authorized, non-secret files and dependencies only; reject unresolved paths, symlink escapes, special files, hard links, and unbounded trees. A filename filter alone cannot recognize all secrets, and hidden/dependency files may be required for real checks. If the authorized input set cannot be established, the check is unavailable.
2. **Trusted fixed check definition.** The check registry is controlled by the harness, not the plan or project under test. A plan selects IDs only. Execution uses fixed argv without a shell; do not run project-defined scripts or load project code outside the sandbox. Even a trusted executable can load untrusted configuration, plugins, or dependencies, so review each adapter and its complete runtime input closure separately.
3. **Fail-closed isolation.** On a supported Linux host, require a tested Bubblewrap capability profile with private user, PID, network and mount namespaces; sanitized environment; no host home, sockets, credential mounts, or writable host paths; read-only minimal runtime and input mounts; bounded scratch; closed inherited descriptors; reduced capabilities; and explicit process, time, memory, output and disk limits. Refuse to run if any prerequisite, launch, or cleanup is uncertain; never fall back to the host, a container daemon, or a less isolated mode. Loopback-only interface visibility is not sufficient proof that network access or all host resources are inaccessible. Verify process-tree termination and timeout behavior.
4. **Evidence and gate binding.** Before mutation, establish the required check's availability and gate path. A check must pass the ordinary permission-gate admission; an internal sandbox subprocess is not permission to bypass a denied tool. Attribute results to input and tool identities, check direct exit/signal/timeout, and invalidate them when relevant inputs change. No model-authored string or sandbox output can assert a verification success.
5. **Portability and rollout.** First specify and test Linux separately. Bubblewrap availability and namespace policy vary by host; macOS needs a separately reviewed adapter, not a claimed equivalent. Run malicious-fixture isolation tests, dependency-closure tests, ordinary gate denial tests, and crash/timeout tests in addition to success-path tests. Until these checks pass, keep the runner inert and report verification unavailable.

The scope and mechanism for securely defining an input closure and exposing a sandboxed verification call through the gate remain open design decisions. Do not silently broaden file access to make a check pass. This investigation does not authorize installing packages or modifying host security configuration.

## 6. Follow-on work, not authorized by this spec

- **Durable effort ledger and resume:** Use one writer and append-only NDJSON in the existing effort directory. Reconcile interrupted events against current state; no automatic rearm. Verify duplicate event handling, torn writes, and stale results. Add spend limits only when meters are adequate.
- **Delegation:** Requires separate authorization and enforceable child admission. Quiesce writers before releasing locks; reconcile ghosts and duplicate deliveries. Back off on throttling, and do not respawn workers whose effects are uncertain. Require confined durable artifacts plus bounded summaries.
- **Review surface:** Consider a read-only projection after ledger semantics stabilize. Never attach an execution action to a parked item.
- **Broader plan intake or capabilities:** Support chat-authored plans only after explicit selection and trustworthy scope normalization. Broader tool admission requires its own threat model, tests, and approval; do not add a generic shell escape hatch.
