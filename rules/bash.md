# Bash

- Never re-send an identical command with no intervening edit or write — its output is already in context.
- Bound noisy searches, diffs, builds and tests at the source with scoped queries, summaries or quiet flags. If full diagnostics may be needed, save the output and return a bounded excerpt that includes the failure diagnostic. Preserve the original command status; inspect the saved output rather than rerunning the command.
- Respect repository-declared toolchain versions.
- Each shell call is a fresh process at the session cwd: use absolute paths, never a path relative to an earlier `cd`.
- Node version managers are absent from non-interactive shells: activate the repo's declared manager in the same call as the node/npm work (for nvm, `source "$HOME/.nvm/nvm.sh"`) — an export in one call never reaches the next.
- Before any `>>` append, probe the target's final byte with `tail -c 1 <file>` and prepend a newline when missing — a missing final newline glues the append onto the last line. The bare probe is the sanctioned read shape, never a bypass.
- `/tmp` and `$TMPDIR` are scratch: writes, redirects, and scratch copies there need no confinement detour — but executing a file written there still confirms, because scratch placement never upgrades a script to trusted.
- `pnpm` in a worktree whose `node_modules` symlinks the main checkout trips verify-deps-before-run and stalls: run from the main checkout or disable that hook.
- Browser work goes through `browser`; shell is not a browser route — no CDP probes or DevTools-endpoint `curl`s from the shell.

## Lesson-log calls
- Before planning from lesson records, inspect the log tail; compose new records with `jq -c -n`. Appends follow the `>>` final-byte probe rule in Bash.
