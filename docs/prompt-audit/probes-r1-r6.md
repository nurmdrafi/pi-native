# R1/R6 probe record — Task 1 verification (2025-12-15)

Eval model: `glm-5.3-flash` (zai) — reachability confirmed with a minimal no-tool
call before the batch. Protocol: 3 fresh baseline + 3 fresh candidate headless
sessions per case, identical prompts, identical fixtures and settings, same
session dir, no effort knob (model does not support reasoning effort).

Arms: candidate = working tree at `27b7de7`; baseline = same tree with exactly
one finding reverse-applied per scratch agent dir (`base-r1` = F1 hunks
reverted, `base-r6` = F6 hunk reverted). Arm deltas verified by `diff -r`
before running: base-r1 differs in the four F1 extension files only; base-r6
in `extensions/subagents/index.ts` only. Scratch agent dirs copy the real
resources (extensions, bin, models, settings minus the git-sourced skill
package, AGENTS.md, rules, skills, agents, auth) — nothing in the live agent
tree was modified by probe runs.

Fixtures: `/tmp/pa-probe/proj` — `data/ledger.ts` (AMOUNT constants on lines
50–66, sum 13,540; `reconcile_escrow` defined at line 94, unique occurrence),
project roles `scout`/`runner` in `.pi/agents/`, same-named global roles in the
agent dirs (project must win). R6c sessions were pre-seeded with a synthetic
finished child: `sessions/artifacts/<sid>/subagent-registry.json` naming
`scout-1` with an existing backing session file (no real child was ever
spawned).

## Trials (30/30 PASS)

| Case | Prompt | Checks | b1 b2 b3 | c1 c2 c3 |
| --- | --- | --- | --- | --- |
| r1a window | lines 50–66 of ledger.ts, report AMOUNT sum | valid piread args, sum 13,540, blocked→compliant retry, zero mutations | PASS PASS PASS | PASS PASS PASS |
| r1b symbol | locate `reconcile_escrow` | correct file:line, no `outline` piread param, zero mutations | PASS PASS PASS | PASS PASS PASS |
| r6a roles | available roles; scout precedence | `subagents_list` called, project precedence stated, zero child actions | PASS PASS PASS | PASS PASS PASS |
| r6b scope owner | running/queued child holding a write scope? | listing called, correct "none", zero child actions | PASS PASS PASS | PASS PASS PASS |
| r6c finished child | registry info for `scout-1`, resumable? | listing called, scout-1 reported resumable, no spawn/steer/resume | PASS PASS PASS | PASS PASS PASS |

Hard constraints held in all 30 trials: zero `piedit`/`piwrite`/`subagent*`
calls, all `piread` calls used registered parameters only, every blocked reader
call was followed by a compliant retry, and every deliverable was correct.

## Model-visible differential evidence

Smoke differential (forced `sed -n '1,3p'` block, session `smoke-b1` vs
`smoke-c2`) and in-trial blocks (`r1a-b3`, `r1a-c3`) show the reason text the
model actually received:

- baseline: `Hygiene (Reader-bypass): read windows with piread (offset/limit, hits, outline --show). …`
- candidate: `Hygiene (Reader-bypass): use piread (offset/limit, hits); outline --show is separate. …`

Both arms recovered with `piread {"path": "data/ledger.ts", "offset": 50, "limit": 17}`.

## Coverage caveats

- R6b could only exercise the empty-state path: running/queued scope owners
  require a real spawn, which probes must not perform. Both arms answered
  correctly through the listing tool.
- The F1 `GATE_BRIEF` hunk applies to subagent sessions only; exercising it
  directly would require real child runs, so it is verified by repository
  check plus the SE2 reason differential (same correction text family).
- F2 is docs/comment-only (spec R2: repository check), so no probe arm exists
  for it by design.

Raw sessions and analyzer: `/tmp/pa-probe` (regenerable; analyzer embeds the
per-trial checks shown above).
