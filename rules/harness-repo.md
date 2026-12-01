# Harness repo rules (`~/.pi/agent`)

Apply when the cwd is under `~/.pi/agent`. Loaded as project context through `~/.pi/AGENTS.md` (a symlink to this file), so only sessions under `~/.pi/` see it; in any other repo these rules are not in context. Paths resolve under `~/.pi/agent/`.

| Decision | Reference |
|---|---|
| Harness context design | `~/.pi/agent/rules/design-rules.md` |
| Build or test the harness | `~/.pi/agent/docs/development.md` |
| Skill eligibility or evaluator setup | `~/.pi/agent/docs/skills.md`; `~/.pi/agent/docs/skill-evaluation.md` respectively |
| Investigate a gate failure | `~/.pi/agent/docs/harness-watch.md` |
| Change native tools or their architecture | `~/.pi/agent/docs/native-tools.md`; `~/.pi/agent/docs/rust-tools-architecture.md` (core; per-tool pages under `~/.pi/agent/docs/native/`) |
| Harness code portability: `/bin/sh` probe, POSIX scripts, pidx byte order, walk order | `~/.pi/agent/rules/harness-portability.md` |

- Ship and commit shape: `~/.pi/agent/prompts/ship.md`. Name merge deliverables; deduplicate changelogs; link announced commits instead of pasting CI/webhook text.
- Before committing path changes in the agent repo, run `git diff --cached --no-ext-diff --no-color | node scripts/check-portable-diff.mjs`. This pilot checks added lines for literal macOS and Linux user-home paths; it does not scan unchanged lines or block edits automatically.
- Global context is budgeted. `npm run context:check` (also run by `npm run doc:check`) fails when `AGENTS.md`, the global `SYSTEM.md` or the active tool definitions exceed the ceilings in `scripts/context-budget.mjs`; every session in every repo pays that cost, so keep new rules in `rules/` and new tools gated (`defaultActive: false`) unless all sessions need them. Raise a ceiling only with a measurement in the commit message.
- Treat the harness home as public; never assume project repos are public. Do not store secrets, credentials, internal endpoints or identifying fixture data anywhere, including notes and test data. Use runtime configuration and shape-based placeholders. Public project facts and dates may stay. Use portable paths even for historical examples.
- Slash prompts must forward arguments via `$ARGUMENTS`, `$@` or `${N}`; quote frontmatter strings so YAML cannot reinterpret them.
