# Local CLI replay

Run the installed Claude Code binary on two throwaway bugfix projects:

```sh
node benchmark/cli-replay/claude.mjs /absolute/path/to/claude bugfix/t1
node benchmark/cli-replay/claude.mjs /absolute/path/to/claude bugfix/t2
```

On macOS this starts a loopback HTTP endpoint with scripted
[streaming tool events](https://platform.claude.com/docs/en/build-with-claude/streaming),
a blank home, and an OS sandbox that allows outbound network only to the
chosen localhost port. It uses a fake key, normal permission mode with a
narrow tool list, and disposes the workspace after grading. The real CLI
must run Read, Edit, and `node --test`; its result is then graded without
a session transcript. No user configuration, accounts, or remote models
are used.

On Claude Code 2.1.348 both pagination and string-search replays passed
all three shared checks: limited edits, green tests, and unchanged test
files. The fake tool sequence and usage counters are prescribed, so this
checks CLI plumbing and integration, not reasoning quality, real latency
parity, token cost, or whether one harness is better. Matched-model runs are separate pending work.

## Codex transport preflight

```sh
node benchmark/cli-replay/codex-preflight.mjs /absolute/path/to/codex
```

The bundled CLI (0.178.0-alpha.5) completed a single scripted Responses
turn, using an empty home, synthetic key, and localhost-only transport. It
did not run any tools. When a synthetic tool call was added, the macOS shell
step could not apply its own sandbox inside the outer sandbox
(`sandbox-exec: sandbox_apply: Operation not permitted`). No isolation was
removed and no Codex bugfix score was produced. Use an environment that can
enforce workspace and network restrictions without nesting that sandbox
before adding a full Codex replay.
