# Project trust and destructive consent

Status: reviewed for planning. Documentation only; no implementation is authorized by this spec.

[Implementation plan](../plans/2026-12-15-project-trust-and-destructive-consent-plan.md)

## Goal

Close two different authorization gaps without moving them into the model prompt. Pi must decide whether a project can supply executable resources at startup. The permission gate must get consent for a specific destructive tool invocation at dispatch time. Project trust is not consent to an operation, and a model selection, prompt, attachment, or tool result is not consent to either.

## Design

| Requirement | Behavior |
|---|---|
| **TC-1: project trust** | Change the shipped Pi setting from `always` to `ask`. Reuse the installed host's trust prompt, remembered decisions, and documented explicit trust override. Do not add a project-trust extension or rewrite existing trust records. An unfamiliar project with trust-requiring resources does not load those resources in headless mode without explicit trust. An ordinary project without such resources receives no new prompt. Remembered denial remains denial unless the user changes it through Pi. |
| **TC-2: one invocation, one consent** | For actions the existing destructive or protected-path checks flag, complete validation and collect the matches for that invocation before prompting. Show the real tool, action, working directory, and affected targets when known. For shell, show the actual command and identify the triggering actions; do not infer that a displayed subset is the complete action. For edits or writes, identify the resolved file and allow the user to review the proposed change. If the available UI cannot present the operation adequately, block it instead of asking for blind approval. Explicit acceptance authorizes only the current request, not a later identical request or a sibling call. Multiple matching rules on the same call must not produce multiple prompts. |
| **TC-3: no prompt-based approval** | Remove ordinary prompt text, command aliases appearing in text, attachments, tool results, and prior confirmations as sources of H2 authority. No in-memory or persistent reuse across tool calls. Decline, timeout, unavailable UI, cancellation, or a changed request/known target before dispatch blocks the call. Workers remain fail-closed; an unattended block reports the required user decision without teaching the model to rephrase, switch tools, or route around it. A user who needs the operation can run it directly or make an explicit decision in the supported interactive workflow. |
| **TC-4: preserve other gates** | Keep the existing set of detected destructive actions and keep required destructive/protected approvals active under `/yolo`, including detected git operations. Non-destructive gates, tool output limits, and existing user-configurable rule severities keep their separate contracts; an explicit config opt-out is not an approval. Gate maintenance remains a separate control-plane decision: model tool calls caught by the existing gate-tree protection remain blocked. Remove its prompt-text exception; do not introduce a maintenance approval mechanism or grant gate-tree write access as a side effect of H2 confirmation. |

Use upstream trust in `settings.json` and one operation-level decision in `extensions/permission-gate/`. Reuse the existing command/path analyzers; do not build another shell parser or trust store. Detection stays distinct from authorization. Bind decisions to the current tool call and the reviewed inputs and known path identity; this reduces substitution risk but does not make detection exhaustive or prevent arbitrary concurrent OS changes. Cancellation is not rollback once a tool has begun. Keep existing audit classifications; do not add raw commands, file content, or arguments to new logs or add permanent prompt text for this policy.

## Boundaries and maintainer choices

- Keep user-selected model and thinking level per run through existing argument/prompt workflows. Do not pin a new model, change selection precedence, or make policy depend on provider.
- Keep automatic compaction disabled by design. Late-session summarization may cost more than completing the remaining work. Manual compaction and handoff stay unchanged.
- Preserve normal `dev` → `main` integration. No branch operation, commit, push, release, or installation is part of this handoff.
- Dashboard routing/rendering, sandboxing and egress, parent budgets, startup repair, atomic writes, type failures, and context catalog failures are separate findings. No change to the upstream Pi install, public tool schemas, or native wire protocols. Existing allowlists and parsers remain mistake-prevention controls, not OS isolation.

## Evidence and acceptance

Baseline is `e393af9`; installed Pi 1.10.0 and checkout SDK 1.8.0 are distinct. `settings.json:4` and `tests/gate/project-trust-native.test.mjs:9–23` pin auto-trust. `extensions/permission-gate/index.ts:362–398,710–777,828–842,1369–1417` contains the current text-derived controls, reusable consent, and git exception. The offline gate fixtures passed 98/98 before any design edits; that green result does not verify the new contract.

1. On the actual managed Pi version, use a credential-free fixture project with a harmless local startup marker. Verify fresh interactive ask, acceptance and denial, noninteractive no-marker by default, an explicit supported trust decision, remembered decisions, and no new prompt for a project without trust-requiring resources. No package installation or model request in these tests.
2. Exercise the real gate through the test stub without executing destructive fixture commands. A generic affirmative, ordinary text containing a slash command, or an attachment grants nothing. Test confirm once for multiple H2 triggers, then require a fresh confirmation on a separate identical call. Test distinct calls in a single batch, different target or inputs, changed resolved target while a prompt is pending, cancel/timeout/decline, headless mode, and child mode. No call may dispatch on a negative or stale decision.
3. Verify built-in and native shell/edit/write paths covered by the existing policy, and confirm `/yolo` does not authorize detected git or protected operations. Preserve commit lint ordering and gate-tree deny behavior. Update only tests and docs that encode the intentionally changed consent contract; keep unrelated fixtures passing and report baseline failures separately.
4. Check before/after the gate fixture counts and the context budget for the affected surface. No new model-facing tools or steady-state prompt growth. Record the exact host version and how trust and approval were tested. Any unsupported trusted startup or headless workflow that genuinely needs destructive operations is a rollout blocker to discuss, not a reason to fall back to prompt-derived consent.

## Rollout and rollback

Expect a first-start decision for a previously unfamiliar repo with project resources, and interactive confirmation whenever a recognized destructive operation is requested. A trusted project does not suppress the operation step. Keep the trust default and gate change independently reviewable so a usability issue can be isolated. If the new confirmation flow fails, stop that operation and retain the deny behavior rather than restore broad assent or approval reuse. Do not erase or reset the user's remembered trust store on rollback.
