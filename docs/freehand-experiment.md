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

Ordinary Pi in this branch starts with built-in `bash` only. The permission gate remains active. A literal bounded `head` read works on regular, non-hidden project files. No native read, edit, write, or shell tool is loaded by the profile.

For session-history lookup, use `/pidx on` to expose `pidx` and `/pidx off` to remove it from context. Use `pi --tools +pidx` to opt in when starting a session. Opt-in alone does not scan logs; a lookup can build or update the local index. Skills and slash prompts remain available.

## Manual features

- Run a skill explicitly (for example, `/skill:auth`) or a saved slash prompt (such as `/standup`). Finding the commands in the menu does not add their bodies to the default system context.
- To make the browser or workers available, launch with one explicitly selected extension: `pi -e "$HOME/.pi/agent/extensions/chrome-devtools-mcp/index.ts"` then use `/browser`, or `pi -e "$HOME/.pi/agent/extensions/subagents/index.ts"` then use `/workers`. Check the command's own prompts and requirements before launching any external action. The ordinary startup does not register either command.
- Use the same explicit extension selection for other optional features. Do not load the Rust replacements for Bash/read/edit/write in this profile; `pidx` remains the separate lookup opt-in above.

Keep FreeHand's `AGENTS.md` at or under 250 words. Measure the actual first request with an isolated local fake provider before attributing any size difference to the harness. Put benchmark drafts outside the workspace's ancestor chain or give them non-context filenames so Pi doesn't discover them as project instructions.

## Optional offline cache warm-up

After moving to a different checkout path or rebuilding the extension cache,
run this once from the same directory where you intend to use Pi:

```sh
printf '%s\n' '{"type":"get_commands"}' | pi --offline --no-session --mode rpc >/dev/null
```

The command asks for the local command list, not a model response. It uses the
same extension paths as ordinary Pi and does not change the feature set. Skip
it on routine launches: Pi already reuses its cache, and prewarming moves the
one-time work rather than removing it. See the [startup measurements](../benchmark/runs/freehand-pi-startup-2026-12-18.md#cache-isolation-follow-up).
