---
description: Harness watch — consume the feedback ledger, fix, monitor, revert
---

Run as the pi-mechanic agent (agents/pi-mechanic.md) — full harness authority with the safety floors.

Run from the agent home, not the current project: resolve the active `--agent-dir` if specified, otherwise `${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}`; verify it contains `agents/pi-mechanic.md` and `package.json` before acting. If the active directory is unclear, ask rather than guessing. In each shell call `cd` there first, then run `npm run harness:status` (ledgers snapshot). Open tasks live in `.cache/harness-watch/tasks.ndjson` relative to that directory — latest record per key wins; work them in count order, highest first.

Per task class:
- **misfire** — reproduce offline against the harness module (scratch under the tmp trees), write the failing regression test in the matching suite, fix the judge, scoped suite green.
- **contradiction** — pick the winning side: the docs mandate the shape → carve the gate; the mandate is stale → fix the doc. Never leave both unchanged; add the canary test that runs the mandated shape through the gate.
- **rule-gap** — the block/failure is right but the model keeps erring: add the invariant line (condition, action, why; never a bare prohibition) to [AGENTS.md](../AGENTS.md), the pibash prompt guidelines in `extensions/pibash/index.ts`, or the permission-gate rule text in `extensions/permission-gate/rules/`.
- **lesson** — the incident in `lessons/harness.ndjson` must end as one of: a fix commit, a doc/rule line, or a regression test. Record which in the task close-out. New records are one JSON object per line with the existing keys (`ts`, `source`, `session_id`, `lesson`); inspect the tail with jq before appending.
- **test-fail** — suite green closes it; a pass-on-rerun is a flake — fix the race or quarantine with a reason, never delete.

Known stall: a pnpm worktree whose `node_modules` symlinks the main checkout trips verify-deps-before-run and repeats; run from the owning checkout instead of re-invoking the same command.

Record each outcome by appending `{...task, status:"fixed", commit:"<sha>", note:"..."}` to the tasks ledger after committing `fix(harness): <one-line>` (harness-scoped paths only; full suite green first — no severity-floor edits, no weakening credential protection, no real paths or secrets in fixtures).

Monitor and revert: for tasks fixed more than 7 days ago, compare `.cache/harness-watch/metrics.ndjson` counts for that source:id before and after the fix date. No drop or a rise → `git revert <recorded sha>` only (never reset/clean), reopen the task with the revert sha noted, and say in chat why the fix failed.

Mechanism, daemon, and scheduling: docs/harness-watch.md.
