# permission-gate: tests and tooling

Everything for the gate lives under `tests/gate/`: cases, harness, fixtures, and the eval
driver. The extension itself keeps only the composition root plus config
(`index.ts`, `loader.ts`, `config.json`); rule modules live in
`extensions/permission-gate/rules/`.

```
runner.test.mjs                       runner: assemble, assert, diet-cap, exit non-zero
harness/helpers.mjs                   extension import, stub API, fixtures, read/edit/bash helpers
harness/preambles.mjs                 preambles, keyed by exact case name
harness/stub.mjs                      minimal ExtensionAPI stub (shared with parity suites)
cases/index.mjs                       assembles every case module into one ordered list
cases/rules/<ruleKey>.mjs             cases for rules.<ruleKey>
cases/rules/editAnchorGuard/          split by area:
  anchor-guard.mjs                      anchor existence / uniqueness / overlap
  validation-binding.mjs                S5 M2/M3 coverage binding
  validation-freshness.mjs              S5 W stale / unread / drift
  validation-anchors.mjs                S5 D4 exact+fuzzy twins
  validation-protected-policy.mjs       S5 H2 policy on protected paths
  compaction-gap.mjs                    C2/C3 compaction dead-zone
cases/scenes/*.mjs                    multi-rule scenes (interplay, normalization, security-*)
fixtures/bash-{allow,block}.txt       fixture tables for the eval
eval/fixtures.mjs                     fixture-driven evaluation (92 fixtures)
eval/run.mjs                          driver behind `npm run gate:eval`
config.test.mjs                       config parsing, severity matrix, destructive table
bypass.test.mjs                       bypass checks against the cap/compression predicates
region-off.test.mjs                   PGATE_EDIT_REGION_GUARD=0 behavior
write-binding-off.test.mjs            writeBindingGuard/reReadGuard off rungs
fixtures/rules-calibrated.json        canonical severities for the runner + severity-specific tests (PGATE_CONFIG)
```

Rule modules in the extension: `anchor-guard`, `bash-cap`, `commitlint`, `destructive`,
`output-scrub`, `read-coverage`, `search-guard`, `toolchain`, `phase`.

Naming: `cases/rules/<ruleKey>.mjs` is camelCase because the filename **is** the rule key
(`rules.commitMessageLint` ↔ `cases/rules/commitMessageLint.mjs`), which makes the pair
greppable in one shot. Section files inside a single rule's directory are kebab-case
(`validation-freshness.mjs`), as are scene filenames.

## Adding a case

1. Put it under the rule it primarily asserts. Multi-rule scenes go in the matching
   `scenes/` module; a new scene gets a new file there.
2. Shape: `[name, "pass" | "blocked", async (pi) => ({ blocked: boolean, reason?: string })]`.
3. Needs prior state? Add a preamble in `harness/preambles.mjs` keyed by the exact case name.
4. Helpers come from `harness/helpers.mjs`. Imported bindings are read-only, so mutable state
   is exposed through functions (`nextId`, `getHydT`/`setHydT`).

## Adding a rule

1. Add the module under `extensions/permission-gate/rules/`.
2. Register the key in `loader.ts` (`RULE_IDS`, and `HARD_RULES` as fits) and set the shipped severity in `config.json`.
3. Add the row to the catalog in `extensions/README.md` — a test fails otherwise.
4. Add `cases/rules/<ruleKey>.mjs`.

## Invariants

- The runner prints `N/N PASS`; a move or split must not change `N` (307 at the 2026-10-27
  split, including the R11 and PH1 cases added that day).
- Decision log: every confirm-path verdict (destructiveConfirm ladder, all five lanes —
  subagent fail-closed, prompt allow, remembered allow, UI allow, decline/no-UI block)
  appends one NDJSON record — `{ts, verdict, rule, commandHash}` (sha256, 16 hex; never
  raw command text) — to `<home>/logs/gate-decisions.ndjson`. The harness points
  `HOME` at a per-process temp dir before importing the gate, so a run never touches
  the real log; a case that needs its own home saves `process.env.HOME` and restores
  it instead of deleting it (a delete leaks the real home to every later case).
- Block reasons keep their family prefix and stay within the diet cap (220 chars; Anchor
  Guard 800). The bracket `enforce` appends on a warn escalation ("[3rd this session —
  warns block]", 33 chars) is harness-added, not rule prose: the runner measures the
  reason without it.
- Attribution is per section, not per assertion: a case that exercises a sibling rule may
  live in the file it was split into. Move it when you touch it.

### Tool preferences vs. approvals

The default `fd` recommendation (`SS3`) remains advisory even when it
fires repeatedly. The explicit error setting still blocks, and the
destructive-approval checks still apply independently.

This follows the separation between [Codex search guidance](https://github.com/openai/codex/blob/main/codex-rs/models-manager/prompt.md)
and [Codex command rules](https://learn.chatgpt.com/docs/agent-configuration/rules).
[Oh My Pi](https://github.com/can1357/oh-my-pi/blob/main/docs/tools/bash.md)
also separates preferred-tool interception from permissions, although its
interceptor can reject a call. [Claude Code](https://code.claude.com/docs/en/permissions#read-only-commands)
and [Antigravity](https://antigravity.google/docs/permissions/) document
approval decisions separately from tool selection. The change does not
adopt their sandbox or approval settings.
