# Subagent orchestration

Enabling tools alone requires no spawn, skill or manual read. Delegate only independent work that benefits from separate context. Give each child a role, scope, relevant facts, allowed write paths, verification and an expected result format. Use the Agents table for unfamiliar roles and the recovery section for failures. Wait for result delivery; do not poll.

Child conduct: `~/.pi/agent/docs/subagents.md` (reaches child sessions — keep lean). Machinery reference: `~/.pi/agent/extensions/subagents/` README. Verbs: `subagent` (spawn), `subagent_message` (steer/resume), `subagent_control` (cancel/restart).

Rex is the sole subagent backend. Install it separately on a supported host; the parent need not be inside Rex. Spawn tools start hidden unless `PI_SUBAGENTS=1`. An explicit `/subagents [agent] [task]` enables them; no preparatory `/subagents on` turn is needed. `/subagents on` only exposes the tools. Use `/subagents off` after the last follow-up to omit their schemas from later requests; it does not erase earlier conversation history. Spawn from the current session only — never detached/background; a print-mode parent exits before results arrive.

Use a stable `taskId` for a delegated work item if it might be dispatched
again. A queued or running task with that ID returns its existing worker
status within the same parent, even if the prompt is reworded. The repeated
call does not change its instructions, tools, budget, or write scope. Use
a distinct ID for an independent review and `subagent_message` for new input
to a running worker. Without an ID, only exact active requests coalesce.
This guard is active-only; it does not reuse completed results or persist
claims across reloads.

## Machinery limits
- Writes discouraged, not enforced — heuristic command-text filter; every role still carries `pibash`.
- Shipped roles take `budget: none`: no ceiling settable, aggregate wave spend unbounded.
- `files_changed` = hashless git-status delta: concurrent siblings land in it; prior-work injection may be stale — verify before relying.
- Unscoped spawns never queue: always declare `files`, or two writers collide silently.
- A queued spawn is not yet a session: `subagent_message` cannot address it ("No subagent named X") and only `subagent_control` can cancel it. Absorb the queued task by steering the running owner; if the residue launches, stand it down.
- `PI_SUBAGENT_EXTRA_EXTENSIONS` replaces the default permission-gate entry — omit the gate path, child runs ungated.
- Cleanup targets owned Rex blocks and empty sessions the harness created. Background jobs, servers, and browsers can outlive the child.
- If Rex cannot split the parent pane, resolve the reported error before retrying. Do not close unrelated panes to make room.
- Live TUI state is not observable from inside the session: capture widget and pane symptoms from the host terminal, not through tool calls.
- A child from an earlier run can still hold a shared file: check for live children across sessions before editing shared prompts or docs.

Terms: fork clone = child cloning the current session (unrestricted toolset). Wave ledger = `plan.md` + `status.jsonl`. Cache = recovered results and history rows.

## Agents
- Definitions in `~/.pi/agent/agents/`, inert while spawn tools are gated. Discovery: project > global; `<project>/.pi/agents/<name>.md` shadows the shipped name outright, `tools:` included. No `model` pin.
- Every definition declares `tools:`; undeclared = denied (deny-by-default). `tools: all` is the one explicit unrestricted route — it warns at spawn; otherwise the unrestricted toolset is reserved for top-level fork clones.
- `tools:` names resolve from extension manifests and the naming convention first (that makes the `-e` path); `registerToolExtension` last. Unresolved names silently fall back to the built-in — so entries name the natives (`piread`, `piedit`, `pibash`) alongside built-in fallbacks.

| Agent | Tools | Role |
| ----- | ----- | ---- |
| architect-reviewer | ls, piread, pibash | Architecture reviewer — read-only pass over structural changes and dependency graphs (pattern adherence, SOLID, coupling, boundaries); use instead of reviewer when the question is structure, not correctness |
| auth-worker | piwrite, piread, piedit, pibash (`auth`) | Auth/session implementer — login flows, token refresh and redirect, cookie-held permissions, route guards and level/hierarchy access control; use instead of worker when the task touches authentication or authorization |
| bench-runner | piwrite, piread, pibash | Benchmark/eval runner — executes frozen candidates and suite arms under hard wall budgets; writes only its result file, reports numbers |
| build-diagnoser | ls, piread, pibash | Diagnoses one reproducible build or typecheck failure and proposes the smallest supported fix without editing files |
| docs-optimizer | piwrite, piread, piedit, pibash (`documentation-writer`) | LLM-instruction and repo-docs optimizer — optimizes rule/instruction Markdown for adherence and token economy; drafts README and CHANGELOG proposals with citation discipline |
| frontend-engineer | piwrite, piread, piedit, pibash (`playwright-tester`) | Frontend implementer — component/UI work, styling, component tests, and non-UI frontend functionality (hooks, state, data flow, API slices); use instead of worker for any task inside the frontend domain, UI or not |
| map-engineer | piwrite, piread, piedit, pibash (`map-integration`) | Map rendering implementer — deck.gl/MapLibre overlays, composite-layer performance, real-time plotting, camera and viewport work, map data flow (Redux-fed layers); use instead of frontend-engineer when the task touches map layers, map state, or map rendering |
| pi-mechanic | ls, piread, pibash, piwrite, piedit, pidx | Agentic harness engineer — owns the self-healing loop; harvests evidence, fixes anything in the harness, verifies, reverts bad fixes |
| product-manager | piwrite, piread, pibash (`brainstorming`) | Product manager — turns a rough idea or feature request into a structured brief (problem, users, scope, numbered acceptance criteria); use before implementation waves when scope is unsettled |
| researcher | piwrite, piread, pibash (`web-search`) | Web researcher — searches with Firecrawl and synthesizes findings |
| reviewer | ls, piread, pibash (`code-reviewer`) | Pre-commit reviewer — reviews the diff for correctness and races before commit+push; structure goes to architect-reviewer, trust boundaries and guard logic to security-reviewer |
| rust-engineer | piwrite, piread, piedit, pibash (`rust-anything`) | Rust implementer — cargo-workspace code changes, clippy/fmt cleanups, unsafe discipline; use instead of worker when the task is Rust |
| scout | ls, piread, pibash | Fast codebase recon — explores files, finds patterns, maps module structure and dependencies |
| security-reviewer | ls, piread, pibash (`source-security-audit`) | Security reviewer — read-only pass over diffs crossing trust boundaries (auth, secrets, injection, data loss) and guard/permission-enforcement logic; use instead of reviewer when the change touches permissions or untrusted input |
| sentry-triage | piwrite, piread, piedit, pibash (`sentry`) | Sentry issue triager — pulls unresolved issues from the self-hosted Sentry (org from SENTRY_ORG in the secrets env), maps stacktraces to repo code, ships failing-test-first fixes, resolves when the token allows (read-only token → fixed-not-resolved + manual-resolve URL), appends NDJSON audit; use for any Sentry issue task instead of worker |
| session-auditor | ls, piread, pibash, pidx (`session-audit`) | Session-history analyst — indexes session logs and extracts turns, tool-call patterns, recurring work, and lessons; use for workflow profiling and post-incident audits |
| ui-verifier | piread, browser (`browser-tools`) | UI verification sweep — drives the running app in the user's Chrome through the `browser` tool (own tab, snapshot, screenshot); verifies rendered behavior, never restarts the server or browser |
| verifier | ls, piread, pibash | Acceptance-criteria verifier — runs the change/probe and reports per-criterion PASS/FAIL; verifies behavior, never fixes |
| worker | piwrite, piread, piedit, pibash (`systematic-debugging`, `ponytail`; `subagent_agents: scout, researcher`) | General-purpose worker — reads, writes, and edits code; fallback when no specialist contract (frontend-engineer, auth-worker, map-engineer) matches |

## Orchestration rules
- Delegate only when it beats inline on speed, accuracy, or context: 2+ disjoint file-sets, a context-heavy read sweep, or an independent check. Overlapping sets serialize — isolation only, never wall clock. Fresh child context costs many times linear; read-heavy parallel work pays, single-file coding does not.
- Stay linear: single-file tasks without independent verification; work past one wave (~10 min); few-minute fixes — even inside a subagent effort.
- Route by contract against the roster; review-only work never goes to worker. Specialist beats worker whenever a contract matches, and the contract is the DOMAIN, not whether the slice has markup: frontend-domain work → frontend-engineer (never worker) — browser-facing UI/styling/component tests and non-UI functionality alike (hooks, state, data flow, API slices); auth/session → auth-worker; map layers/rendering → map-engineer. Worker is the fallback for work outside every specialist's domain (tooling, scripts, config, build plumbing), not the default. Only an agent declaring `subagent_agents` (today `worker: scout, researcher`) spawns children — that field, not `tools:`, is the enforced allowlist. Depth stops at two (no spawner declares `subagent_agents`); grandchildren inherit the gate, outside the child cap. Table and `~/.pi/agent/agents/` frontmatter stay in sync.
- One task = one agent = one file-set. Disjoint sets spawn in the same turn; any shared file forces the next wave. A directory claim owns its whole subtree — a sibling naming a nested file queues. Queued ack = failed partition: narrow the owner's scope by steer, never wait out the queue. Start a downstream agent early only on a fixed input contract; steer the correction if it changes.
- Bake facts into every prompt: paths, line numbers, shapes, contracts, verification command, report format. Verification names the scoped test, never the full suite (that is the orchestrator's end-of-wave gate, run once). 5–10 anchors cut a child to ~1/3 the turns; a worker that explores is a linear worker plus overhead — scrape facts or send a scout. Deliverable = machine-readable file; report = pointer + headline numbers, never restated contents. Child without file-write tools → hand-walked numbers only.
- Spawn with `agent`, a stable task-specific `name` (resume handle), explicit `files` + `cwd` at the target package — `files`/`cwd` do the locking, not the scope sentence. Paste `cwd` from the session cwd field verbatim, never retype it; carry an absolute repo path in the prompt as recovery. Then end the turn: no polling, sleeping, tailing logs, fabricating results.
- Children run unattended: a denial is not permission to reroute. Use `ask_question` for a decision the parent must make and wait for its reply. Each child can have only one pending question; an unanswered question is not authorization.
- Budget cutoff = signal, not failure — resume by name. A ceiling applies only to a fork clone, sized far above the estimate.
- Provider-transient death (429, 5xx, overload, reset): auto-resume the same session once; the delivery names the resume, never a fresh spawn (that re-pays the whole context). Other failures: resume the same name with a nudge; fresh spawn only for new work. Rate-limited with children live: serialize — one resume per report-back, never a whole wave. Blocked child's question → answer by steer (wait burns wall clock). Run looping or repairing >5 cycles → steer it to stop and report. Pane lost before reporting: resume the same name once; two consecutive losses on one lane = flaky lane — verify inline, never a third identical dispatch.
- Follow-ups resume the same name (warm context); keep prompts prefix-stable. If a result lacks evidence for a criterion, ask for that criterion and its deciding check or source, not a transcript or a full rerun. Mark it unverified until the evidence arrives. A result recovered from a dead session is information — act only if action is needed.
- Max 6 children at once — doctrine, not code cap (default 5, grandchildren outside both; workflows may set stricter lanes). Ledger each finished wave: one `status.jsonl` line per agent (verdict, paths); work from the ledger, not re-delivered results. Prefer a fresh session over compacting a large effort.
- State task-specific permissions and constraints, not a copy of the parent's instructions. For a one-off check, the result and verification command suffice; reserve a durable effort ledger for multi-wave or cross-session work.
- Tasks scope-driven and measurable. Before spawning: check ledger, history, cache for equivalent work; reuse, don't duplicate. Plan-driven implementation: confirm the gap is real (git log -S on the plan's key symbols, or one rg) before spawning.
- Wave autonomy: pending work + free file-set → start immediately; ask only scope, priority, cost, or safety decisions the user must own; on wave completion dispatch the next unblocked wave without prompting.
- While children run, do independent work if it advances the request; otherwise end the turn. Completion wakes the parent. Repeated steers or queued tasks mean the next wave needs clearer briefs or disjoint scopes, not more workers.
- An `@`-mention attachment can differ from disk HEAD: diff the attachment against the file before trusting it.
- Stagger heavy concurrent children — parallel waves hit provider 429 and die without a failure line; back off, re-check live state, then resume.
- On delivery, run the confirmation check. For a multi-wave effort, update the ledger and dispatch the next unblocked task.
- End every wave with an independent check before the next; never merge unverified parallel work. Scale: small diffs (under a few hundred lines) or machine-checkable criteria → verification command inline by the orchestrator; larger or subjective → reviewer for diffs, verifier for criteria.

## Effort ledger and resume
- One directory per effort: `~/.pi/efforts/<id>/`, outside repos (in-repo only where `.pi/` is gitignored); short slug id, chosen once. Orchestrator-owned: children never write it, never see it — copy needed facts into the prompt.
- `plan.md`: goal, wave order, one row per task. `status.jsonl`: one line per state change. Formats and reconcile one-liners: README.
- Fresh session: read `plan.md`, replay `status.jsonl` (last line per name wins), reconcile:
  - running + live → leave it; running + absent → history row decides (present = delivered, missing = failed)
  - delivered, unverified → run the check; queued + absent → re-dispatch same name unless scope locked; verified → skip
- Dispatch the first wave whose deps are all verified; seed prompts from plan rows. An effort never closes with delivered-but-unverified rows: final reconcile runs each missing check or records why skipped.
- Crash resume: measure ground truth first — error counts and working-tree diff of the scope, not self-report. Resume once; a second termination, or zero progress against that baseline → abandon: re-chunk the remainder into smaller fresh tasks, delete the dead session's untracked scratch/probe files.
