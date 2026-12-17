# freehand: ordinary Pi experiment

This branch uses the normal Pi executable. There is no alternate launcher, custom context file, or change to ordinary permissions. Microsoft FreeHand is a separate executable and remains the comparison baseline.

## Folder map

| Folder or file | What it does |
| --- | --- |
| `AGENTS.md`, `CLAUDE.md`, `rules/` | Existing coding guidance; loading follows Pi's usual context and trust settings. |
| `settings.json`, `models.json` | Pi configuration and model definitions. Do not copy private auth into an experiment. |
| `extensions/` | Runtime features such as permission checks, native tool adapters, browser, subagents, and handoff. |
| `rust-tools/` | Native tool source, including the implementation behind `pibash`. |
| `skills/`, `agents/`, `prompts/` | Reusable guidance, worker roles, and slash prompts. |
| `scripts/` | Setup, maintenance, and standalone reusable scripts. |
| `benchmark/`, `tests/` | Replays, benchmark reports, regression fixtures, and tests. |
| `dashboard/` | Session and usage dashboard. |

## Compare the right profiles

- Run ordinary `pi` for the normal harness, including whichever extensions and tools your configuration enables.
- For the built-in Bash comparison on a disposable fixture, run `pi --no-extensions --no-mcp --tools bash`. This is an explicitly reduced profile, not the normal configured harness. No prompt or context override is applied. Do not use this profile as a replacement for the controlled ordinary harness on real files.
- Run `freehand` for the original reference. Use equivalent isolated scratch fixtures for both. Use an offline scripted provider for deterministic replays. A live comparison should use the same explicitly approved model, correctness checks, and provider-reported usage. Request bytes from an offline replay are not billed tokens.

The earlier Docker launcher experiment is preserved in Git history; it's not required for this comparison.

Ordinary Pi in this branch starts with built-in `bash` only. The permission gate remains active. Without a reader, a literal `head -n 1..80` on a regular, non-hidden project file is supported. Opt in to a reader for broader inspection. To opt in to a native tool, add its `+extensions/<name>/index.ts` entry to `settings.json` and start a fresh session with `pi --tools +<name>`. When `pibash` is active, the existing preference routes shell work to it. Skills and slash prompts remain available; no model call is required to change the profile.
