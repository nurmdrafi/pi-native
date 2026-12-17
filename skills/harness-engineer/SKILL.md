---
name: harness-engineer
description: >
  Inspect, audit/score, and improve THIS pi harness — AGENTS.md budget, skill
  catalog, token efficiency, portability, prompt anti-patterns (emphasis
  boosters, verification rituals, stale examples, contradictions, dated
  configs, secret hygiene). Use when: "audit harness", "anti-pattern audit",
  "audit my skills/prompts/extensions", "health score", "trim skills",
  "improve the harness", or the harness feels bloated.
disable-model-invocation: true
---

`<skill-dir>` = this skill's directory (`location` attribute on the injected skill tag; normally `~/.pi/agent/skills/harness-engineer`). All `scripts/`, `references/`, `assets/` paths in this skill resolve under it — never the session cwd.

# Harness Engineer

Make harness leaner, more cache-stable, fully portable (macOS+Linux). Evidence over opinion. Prefer deletion + lazy-loading.

## Non-negotiable principles

1. Minimal core — delete before add. Never bloat permanent prefix.
2. Cache sacred — system prompt + tool defs + AGENTS.md + skill *descriptions* byte-stable per session. Fresh session after prefix changes.
3. rg first — code navigation via `rg`. Bash only for real side-effects (tests, builds, git, pkg managers).
4. Manual workflows — invoke `/skill:harness-engineer` only on user request. This skill owns shared harness rules; related skills link to the applicable section without invoking this workflow or duplicating its rules. Keep global `AGENTS.md` project-neutral.
5. Portability — resolve roots at runtime, keep tracked paths checkout-relative or use placeholders, and target macOS and Linux without unguarded OS-only commands.

## Pi-native checkout rules

These rules apply to the Pi-native checkout containing this skill. Resolve it from `<skill-dir>/../..` and confirm the target before edits or commands; do not apply them to an unrelated cwd.

### Context and verification

- Look up Pi specifics in the owning skill or the relevant Pi reference for the task. Use bash syntax for Pi shell tool calls, independent of the user's interactive shell.
- Offer `/compact` at a phase boundary only if context is getting in the way. For a manual compaction, preserve key decisions, changed paths, verification commands and results, blockers, and next steps.
- Before and after changing global context, default tools, or skill discovery, run `node scripts/context-budget.mjs` from the checkout. Measure the affected default and invoked paths separately. Raise a ceiling only with a measurement and rationale in the commit message.
- Keep optional tools gated and manual skills out of the advertised catalog. Use a fresh session after changing the startup prefix.
- Before committing staged path changes, run `git diff --cached --no-ext-diff --no-color | node scripts/check-portable-diff.mjs`.

### Prompts, artifacts, and incidents

- Forward slash-prompt arguments via `$ARGUMENTS`, `$@`, or `${N}`. Quote frontmatter when YAML could reinterpret a value.
- Treat tracked fixtures, reports, notes, and other artifacts as public. Use portable placeholders, not credentials, private endpoints, or identifying data.
- For an incident, add one JSON record to `lessons/harness.ndjson` with `ts`, `source`, a resolvable `session_id`, and `lesson`. For tool defects include path, file size, and exact anchor or payload hash; never copy private payloads. Encode the record as JSON and check the final byte before appending. The watcher consumes records; it does not write them.
- When preparing a ship change, name merge deliverables, deduplicate changelogs, and link announced commits rather than pasting CI/webhook text.

### Task references

| Task | Checkout-relative reference |
|---|---|
| Prompt loading and defaults | `rules/design-rules.md` |
| Builds and tests | `docs/development.md` |
| Gate failure | `docs/harness-watch.md` |
| Native tools | `docs/native-tools.md` (overview, architecture, optimization) |
| Skill discovery/evaluation | `docs/skills.md` or `docs/skill-evaluation.md` |
| Private tool settings | `rules/env-setup.md` |
| Session cost and media | `docs/development.md` (session-cost script, local media CLI) |
| Shell/file-tool failure | pibash prompt guidelines in `extensions/pibash/index.ts`; permission-gate rule text in `extensions/permission-gate/rules/` |
| Subagent internals | `docs/subagent-orchestration.md` |
| Paths, scripts, formats | `rules/portability.md` and `rules/harness-portability.md` |
| Commits, pushes, local history rewrite | `prompts/commit-and-push.md` |

## Targeted investigations

For a bounded session or token question, use the requested event window and pidx extracts. Report expanded user skill tags separately from model tool reads. A body read can be evaluation, editing, or a user-requested continuation: check the surrounding task before calling it autonomous use. Do not open skill bodies to count loads. Measure only the affected surface before and after; the catalog inventory, score, watermark and retention workflow below are for full audits, not targeted investigations.

## Full-audit snapshot

Before any edit + at end, capture:

```sh
wc -c ~/.pi/agent/AGENTS.md
# skill count + description byte sizes
ls ~/.pi/agent/prompts/*.md 2>/dev/null | wc -l
# portability hits (check below)
```

Report BEFORE → AFTER every field. No improvement claim without number.

## Scope

- `~/.pi/agent/` (+ project `.pi/`): `AGENTS.md`, `settings.json`, `models.json`, skills, prompts
- `README.md`, `CHANGELOG.md`, `audit-reports/skills/skills-audit.md` — living map; re-read before any change

`README.md` missing → create minimal first.

## Audit mode

One skill = full loop: inspect → audit/score → diagnose → change → measure → log. Audit-only: report findings without editing. Advance the watermark only for an approved audit close-out; session deletion requires separate explicit approval.

0. Watermark check — read `~/.pi/agent/audit-reports/.watermark.json` (`auditedThrough`, ISO ts). Session-derived scans scope strictly to session files whose filename timestamp is newer (parse it — filenames dash the time `YYYY-MM-DDTHH-MM-SS…`; plain string compare mis-orders same-hour case vs colon-format watermark); never re-audit covered sessions. No watermark → everything unaudited.
1. Inventory (chars/4 = token heuristic):
   - Context files: run the harness's `scripts/context-files.mjs` against the target session's working directory and agent directory. Use Pi's loaded order and byte counts, not just global `AGENTS.md`.
   - Every skill: `description` char count → tokens (extract frontmatter only, never load bodies).
   ```sh
   node ~/.pi/agent/scripts/context-files.mjs --cwd "$PWD"
   awk '/^description:/{f=1;next} /^---/{f=0} f' ~/.pi/agent/skills/*/SKILL.md | wc -c
   ```
2. Permanent floor = context tokens + advertised skill-description tokens. Exclude opt-in skills from startup; measure custom system/append prompts separately.
3. Health Score — start 100, deduct:
   - context > 800 tok: −10
   - context > 1,300 tok (hard ceiling): −30 + report carries a trim proposal or a recorded user sign-off — floor growth is a decision, never drift
   - skill count > 15: −10
   - any single desc > 250 tok: −10
   - avg desc > 100 tok: −10
   - huge body (>2,000 tok) AND long desc (>100 tok): −5/skill (progressive-disclosure failure)
   - AGENTS.md ↔ skill rule duplication: −5/overlap
   - vague/missing descriptions: −5 each
   - skills-dir pollution (node_modules, .zip, ._*): −5/class
   - portability quick-check hits in functional files: −5/class
4. Anti-pattern sweep — prompt-quality + security checks orthogonal to score: run [references/anti-pattern-audit.md](references/anti-pattern-audit.md) checklist over skills, prompts, extensions (rg-signature pass first, read flagged regions only, calibrate earned emphasis vs boosters). Findings get own report section; fixes = separate proposals (Workflow step 3).
5. Report → matching `~/.pi/agent/audit-reports/{harness,skills,sessions}/` subdir, `<date>T<time>Z-<topic>.md` (filename carries date; header records machine provenance — `uname -srm` + `uname -n`, repo runs from multiple machines/OSes) — structure: executive summary, inventory table, top consumers, overlaps, score breakdown, delta vs previous report if present. If permission-gate/extensions changed since the previous report: run `npm run gate:eval` first and include the pass-rate delta (standing eval cadence — harness changes re-verify like releases).
6. Report BEFORE → AFTER numbers; recommendations ranked by impact. Implement only on request, then log per *Workflow* step 5.
7. Close an approved audit — advance `.watermark.json` `auditedThrough` to the newest covered session. Report eligible session logs without pruning them; deletion is a separate, explicitly approved action.

## Workflow

1. Discover — loaded context files, skills (name + desc + path), prompts, non-portable items. Re-read `README.md`. BEFORE snapshot.
2. Diagnose — rank by impact: unused/overlapping skills, AGENTS.md bloat belonging in a skill, bash-used-for-search, non-portable paths, unstable prefix material.
3. Propose — prefer deletions/merges. Per change: path, before→after, why (cache/tokens/portability), risk, rollback.
4. Implement — approved/safe edits only. Ask before destructive/large writes. Tell user fresh session after prefix changes.
5. Persist — dated entry at TOP of `CHANGELOG.md` (latest-first; include `Measured:` before→after). Update `README.md`/`skills-audit.md` when architecture or skill set changes.

Optional deep evidence (only on request — skill-usage/token audit):

- `pidx --report usage` — per-model token profile (input/output/reasoning per turn, cache %, cost), top-5 cost-tail sessions, first-turn prefix trend. Reads pidx's cached extracts, so it costs milliseconds; the active session is excluded by pidx's discover invariant. Prefer this over hand-written JSONL analysis.
- `python3 scripts/audit_toolcall_rules.py [path]` — checks session JSONL (file or directory; default last 5) for inefficient tool calls and reports batching stats. Its heuristics are not the active permission-gate rules.
- `python3 scripts/error_audit.py [path]` — error mining: joins toolResult.isError back to originating toolCall input; reports by tool/kind/project + top failing command heads (default all sessions).
- A/B prefix cost: `bash scripts/make_test_home.sh <skills-csv> [dest]` builds temp HOME with those skills model-visible (real harness untouched); `bash scripts/ab_prefix.sh "<prompt>" <dest> [model]` runs one prompt under both configs, prints first-turn tokens / cache-read / cost / wall time.
- Evidence (L2-vs-L3 benchmark, 10 runs): `assets/l2-vs-l3-matrix.json` — only tavily-search fired (enabled model-visible as result); L3-as-a-set failed ≤20% median-cost rule.
- pi sessions: `~/.pi/agent/sessions/*/*.jsonl` — skill loads, `/skill:` invocations, correction words
- `scripts/skill_usage_audit.py` is a legacy frequency inventory, not an attribution report: it combines user tags with built-in `read` calls and misses native `piread`.

## Portability quick-check

```sh
rg -n '/Users/|/home/|pbcopy|pbpaste|osascript|/opt/homebrew|launchctl' \
  ~/.pi/agent/AGENTS.md ~/.pi/agent/settings.json ~/.pi/agent/models.json \
  ~/.pi/agent/*.sh ~/.pi/agent/prompts/ ~/.pi/agent/skills/ \
  --glob '!**/harness-engineer/**' --glob '!**/node_modules/**'
```

Zero hits required in functional files.

## Output format

- BEFORE snapshot
- Problems (by impact)
- Recommended changes (diffs + risk)
- Actions taken
- AFTER snapshot + delta
- Portability status
- Changelog entry (`Measured:` line required)

## Goal

Smaller, stable, cache-friendly, rg-first, fully portable harness.
