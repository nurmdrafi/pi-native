# freehand: ordinary Pi experiment

This branch uses the normal Pi executable. There is no alternate launcher, custom context file, or change to ordinary permissions. Microsoft FreeHand is a separate executable and remains the comparison baseline.

## Folder map

| Folder or file | What it does |
| --- | --- |
| `AGENTS.md`, `CLAUDE.md`, `rules/` | Existing coding guidance; loading follows Pi's usual context and trust settings. |
| `settings.json`, `models.json` | Pi configuration and model definitions. Do not copy private auth into an experiment. |
| `extensions/` | Runtime features such as permission checks, native tool adapters, browser, subagents, and handoff. |
| `rust-tools/` | Standalone `pidx`, `outline`, and `docheck` built by this branch; legacy tool sources still present pending migration. |
| `skills/`, `agents/`, `prompts/` | Reusable guidance, worker roles, and slash prompts. |
| `scripts/` | Setup, maintenance, and standalone reusable scripts. |
| `benchmark/`, `tests/` | Replays, benchmark reports, regression fixtures, and tests. |
| `dashboard/` | Session and usage dashboard. |

## Compare the right profiles

- Run ordinary `pi` for the Bash-only profile. Earlier results labeled **gated** were recorded before the local settings changed; they do not establish behavior for later profiles.
- Run `freehand` for Microsoft's separate reference. Use equivalent disposable fixtures and a local scripted provider for offline comparisons. A live comparison requires explicit approval of the exact model; compare correctness before provider-reported usage. Request bytes are not billed tokens.

The earlier Docker launcher experiment is preserved in Git history; it's not required for this comparison.

Ordinary Pi starts with built-in `bash` only and does not autoload extensions. The four native read, edit, write, and shell replacements are not part of this profile. Keep experimental profiles confined to a disposable workspace. The checks described below were run with the gate enabled unless stated otherwise.

Bash compatibility was rechecked with 16 offline repair replays (eight per log arm): bounded source read, failed syntax check, targeted log search, edit, and passing verification. The targeted search needs the installed `rg` on PATH. All replays exposed only Bash and sent no retired tool suggestions in the captured system or tool text.

For session-history lookup, start a new session with `pi -e "$HOME/.pi/agent/extensions/pidx/index.ts"`, then use `/pidx on`. Use `/pidx off` to remove its schema from context. Loading the extension or exposing its tool does not scan logs; a lookup can build or update the local index. Skills and saved slash prompts remain available.

## Manual features

- Run a skill explicitly (for example, `/skill:auth`) or a saved slash prompt (such as `/standup`). Finding the commands in the menu does not add their bodies to the default system context.
- To make the browser or workers available, launch with one explicitly selected extension: `pi -e "$HOME/.pi/agent/extensions/chrome-devtools-mcp/index.ts"` then use `/browser`, or `pi -e "$HOME/.pi/agent/extensions/subagents/index.ts"` then use `/workers`. Check the command's own prompts and requirements before launching any external action. The ordinary startup does not register either command.
- Use the same explicit extension selection for other optional features. Do not load the Rust replacements for Bash/read/edit/write in this profile; `pidx` remains the separate lookup opt-in above.

Use the `dev` version of `AGENTS.md` as the baseline. Keep its engineering,
verification, and safety guidance. Do not require an extra plan approval for
clearly requested reversible work or require a script-first workflow. This guidance does not grant permissions or replace safeguards.

On this Mac, 12 interleaved warm launches per variant used the same Bash-only
profile and a scripted loopback provider. The former short instructions sent
4,552 bytes to the first request (133.2 ms median); unmodified `dev` instructions
sent 7,978 bytes (132.3 ms); the adjusted `dev` instructions sent 7,646 bytes
(132.2 ms). These sizes are request bytes, not billed tokens. No model was called,
so this does not measure whether the model makes better decisions.

Keep benchmark drafts outside the workspace's ancestor chain or use
non-context filenames so Pi does not discover them as project instructions.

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


## What manual activation costs

First request to a scripted loopback provider on the Home Mac: eight fresh
processes per row, with reused extension paths and warmed caches. No browser
session, worker, or model was invoked.

| State | Advertised tools | First request | Launch to request, p50 |
| --- | --- | ---: | ---: |
| Ordinary startup | Bash | 4,564 B | 130.5 ms |
| pidx opted in | Bash, pidx | 6,104 B | 130.2 ms |
| Browser extension loaded, inactive | Bash | 4,574 B | 132.1 ms |
| Browser tool on | Bash, browser | 5,247 B | 132.2 ms |
| Workers extension loaded, inactive | Bash | 4,574 B | 134.5 ms |
| Worker tools on | Bash, three worker tools | 7,921 B | 135.6 ms |

Registering optional commands is not the same as exposing their tool schemas.
Keep each tool inactive until its task needs it.

## Keep noisy output local

Save the full output, preserve the exit status, and return only relevant lines:

```sh
log=$(mktemp) || exit 1
status=0
node --test >"$log" 2>&1 || status=$?
printf 'Test log: %s (exit %s)\n' "$log" "$status"
if [ "$status" -ne 0 ]; then
  rg -n -m 8 -e '^not ok|Error:' -- "$log" || :
fi
exit "$status"
```

Inspect the saved log rather than rerunning solely to see the same error.
The [failed-build comparison](../benchmark/runs/freehand-build-recovery-2026-12-18.md)
covers diagnosis, repair, and verification. This is an optional shell pattern,
not a rule injected into the model context.


## Setup scope

The experimental setup and pull hook no longer build, install, or restart
the four excluded Rust replacements. Setup still builds pidx, outline,
and docheck; the pull hook and health check keep those utilities available.
Existing ignored binaries aren't uninstalled so switching to `dev` doesn't
remove anything from that working setup. Bundled worker roles use built-in Bash for shell work; the UI verifier
keeps built-in read for screenshots and the session auditor keeps pidx.
Historical native benchmarks remain separate from the default profile.
