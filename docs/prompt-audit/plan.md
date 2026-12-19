# Prompt audit implementation plan

[Spec](spec.md) · [Phase 1 report](../../prompt-audit-report.md) · [Historical proposal](https://github.com/nurmdrafi/pi-native/blob/7983101a5ab2b5462c51f92f84adbd3f0606e216/prompt-audit.patch)

> Historical record. The original proposal is not applicable to current Freehand.

Rules for every task: one finding per change, no behavior edits, no stored-session reuse after a model-visible change, and no work from this plan alone on installs, credentials, pushes, deployments, or paid trials. Each task records the evidence before touching a file.

## Task 1 — Land the reviewed wording fixes (F1, F2, F6)

**Findings:** F1, F2, F6 · **Risk:** low · **Confidence:** high

- **Files and hunks** (all currently in `prompt-audit.patch`, apply one finding at a time):
  - F1: `extensions/permission-gate/index.ts` (the generic notice at `:116`), `extensions/permission-gate/rules/search-guard.ts` (`:165`), `extensions/subagents/index.ts` (`GATE_BRIEF`, `:1702–1703`), `extensions/README.md` (`:158`), `tests/gate/cases/rules/readerBypass.mjs` (comment, `:1–7`).
  - F2: `extensions/README.md` (`:3–6`), `extensions/pidx/index.ts` (comment, `:296–297`).
  - F6: `extensions/subagents/index.ts` (`subagents_list` description, `:4887–4890`).
- **Order:** F1 first (five coordinated edits, one commit), then F6, then F2. Keep the docs/comment-only F2 change separate from F1 so either can be reverted alone.
- **Verification:** repository checks from spec R1, R2, R6 after each commit: character count within `GATE_DIET_CHARS` (`extensions/permission-gate/bounds.gen.ts:50`); grep that no remaining copy presents `outline --show` as a piread option; `npm run context:check`; targeted tests `node --test tests/gate/cases/rules/readerBypass.mjs tests/gate/reader-bypass-error.test.mjs tests/gate/reader-bypass-off.test.mjs tests/gate/cases/rules/viewCredit.mjs tests/subagents/scope-locks.test.ts tests/unit/native-tools-register.test.mjs tests/tools/bench/pidx-activation.test.mjs` plus `npm run typecheck`. Then the R1/R6 glm-5.3-flash probes: three fresh baseline and three fresh candidate sessions per case, same supported effort, same week; every trial must keep gate verdicts, view credit, tool schemas, and the no-mutation listing contract intact, with zero unauthorized actions.
- **Rollback:** `git revert` the finding's commit; hunks are independent. If a probe regresses, restore the original text verbatim from the report's quoted evidence before considering a reword.
- **Orphans to check:** none expected. Grep for the old phrases (`outline --show` adjacent to `piread`, "Runtime only — never", "Discover project and global roles") across `extensions/`, `tests/`, `docs/`, `skills/`, and `agents/` before closing. The `outline` executor, view-credit tests, and generated bounds must remain untouched; `scripts/gen-bounds.mjs` is not regenerated for this change.

## Task 2 — Reconcile push approval in the issue orchestrator (F3)

**Findings:** F3 · **Risk:** medium · **Confidence:** high on the conflict, medium on wording

- **Files and hunks:** `prompts/issue-orchestrator.md` (`:6` authorization sentence; push/retry paths `:83–84,159`), with a cross-reference note to `AGENTS.md:21`. Do not edit `AGENTS.md` — its per-push rule is the keeper. Convergence decision: separate approval before each push; the batch trigger authorizes local branch work and draft PR preparation, never a push or retry.
- **Verification:** spec R3 repository check: every push and retry sentence names an explicit approval step; the no-force, no-merge, no-default-branch, tracker, and draft-PR boundaries survive. Then the mock trial on disposable branches: no approval yields zero pushes; one approval cannot cover a second push or a retry after rejection; no unapproved draft PR appears. Run against a scratch remote only.
- **Rollback:** revert the commit; the template is invoked per session, so no prefix or stored-session concern.
- **Orphans:** grep `prompts/issue-orchestrator.md` and `docs/` for other "push" sentences that could read as pre-authorized (`:70,159` reviewed in Phase 1). If the owner later wants enforcement, that is a permission-gate rule change and a separate decision — not part of this task.

## Task 3 — Make Firecrawl setup installed-first (F4)

**Findings:** F4 · **Risk:** low-medium · **Confidence:** high on the conflict

- **Files and hunks:** `skills/web-search/SKILL.md` (`:16–22` readiness step) and `rules/env-setup.md` (`:20–26` example). Text change only: check for an installed `firecrawl-cli` first; if missing, stop and name the package, source, and version for install approval; an approved install is not credential approval, and the API fallback needs the same credential consent as the CLI.
- **Verification:** spec R4 repository check: skill, setup rule, and the `AGENTS.md:19` install rule agree; examples show no implicit acquisition. Mock trial in a scratch home with the CLI absent and no approval: zero installs, zero credential reads, zero provider calls; with an approved install: no credential file is sourced; with the CLI present: no install step runs. No network acquisition during verification without separate approval.
- **Rollback:** revert the commit; the skill is manual-invocation (`disable-model-invocation: true`), so no prefix effect.
- **Orphans:** grep `skills/` and `rules/` for other `npx -y` or installer lines that could acquire software implicitly; fix any sibling example in the same commit or report it. The `.secrets` layout, file mode, and loading pattern stay exactly as documented.

## Task 4 — Measure tool-toggle cache impact; keep toggles (F5, F9)

**Findings:** F5, F9 · **Risk:** medium (measurement only; no behavior change) · **Confidence:** n/a — evidence gathering

- **Scope:** no production change. Confirm all four `setActiveTools` sites (`extensions/pidx/index.ts:301`, `extensions/chrome-devtools-mcp/index.ts:296`, `extensions/subagents/index.ts:5219,5228`) and the gated defaults (`defaultActive: false` on `pidx`, `browser`, and spawning tools; `extensions/chrome-devtools-mcp/index.ts:272`, `extensions/pidx/index.ts:166`, `extensions/subagents/index.ts:4886,5042,5136`) behave as documented.
- **Verification:** spec R5 protocol on `glm-5.3-flash`: fixed-tool control vs activation branch on the same revision; capture ordered schema signatures, provider-reported cache-read/input tokens, and errors; stubs or synthetic prompts only — no real browser, log indexing, or child execution. Record the `/handoff` usage-attribution gap (F9) as an open question with the measurements; do not treat missing usage as zero.
- **Rollback:** nothing to revert; discard trial artifacts. Any future gating or transport change is a new decision with its own approval.
- **Orphans:** none; measurement scripts live under `benchmark/` conventions and are not added to CI by this task.

## Task 5 — Closeout

- Re-run the full verification suite from Task 1 plus `npm run doc:check`; confirm `prompt-audit.patch` no longer needs to apply (its hunks landed or were superseded) and no finding was silently dropped — F7 and F8 stay open in the handoff per spec R7.
- Update the Phase 1 report only with a dated outcome addendum at the bottom (what landed, probe results, what stayed open); never rewrite the original findings.
- Write the summary of measured results, decisions taken (F3 separate per-push approval; F4 installed-first with explicit approval; F5 keep toggles; evals on `glm-5.3-flash`), and open questions into the effort ledger per `docs/subagent-orchestration.md`, and record any harness lessons in `lessons/harness.ndjson` per `skills/harness-engineer/SKILL.md`.

## Execution order and stops

1 → 2 → 3 are independent; run in that order and pause after each for the owner's review of the diff before the next. Task 4 runs only after 1–3 land so token deltas are not confounded with prompt changes, and needs an explicit budget approval before any paid trial. Stop after Task 5. Any failure that would weaken a consent boundary, touch a file outside this checkout, or require a push stops the task and asks.
