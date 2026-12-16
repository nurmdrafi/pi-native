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
parity, token cost, or whether one harness is better. Codex and matched-model
runs are separate pending work.
