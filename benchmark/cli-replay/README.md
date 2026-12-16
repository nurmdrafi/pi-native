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

## Pi Native and Claude Code: shared bugfix replay

Run the same fixture and grader with local Pi 1.10.0, its actual native tools
and permission gate, and an in-process scripted provider with networking
fully blocked:

```sh
node benchmark/cli-replay/pi-native.mjs bugfix/t1
node benchmark/cli-replay/pi-native.mjs bugfix/t2
```

Three fresh runs of each fixture per harness, alternating order, passed
**6/6 for Pi Native and 6/6 for Claude Code 2.1.348**. Both used one read,
one edit and one test call per run. Pi used a batch of two exact edits in
one call; Claude's scripted call replaced the corresponding source block.

| Fixture | Pi Native read / edit / test bytes | Claude Code read / edit / test bytes | Median total |
| --- | ---: | ---: | ---: |
| Pagination | 314 / 50 / 289 | 335 / 185 / 289 | 653 vs 809 |
| String search | 334 / 50 / 289 | 355 / 185 / 288 | 673 vs 828 |

Totals are medians of text-block UTF-8 bytes returned to the scripted
provider, not shell stdout lengths or billed tokens. Test timing strings
can vary a few bytes. On these two fixtures, Pi Native sent about 19% less
tool text; most of the difference came from the edit acknowledgement. The
replays do not measure the tool-call input, system prompts, total tokens,
decision quality, or end-to-end user-perceived latency. A live matched-model
comparison and Codex's full tool score remain separate work.

### One-command paired check

```sh
node benchmark/cli-replay/compare.mjs /absolute/path/to/claude 3
```

This runs both tasks, alternates which harness starts the pair, validates the
same three grader checks and the expected tool sequence, and prints medians
for text delivered to the scripted provider. A failed or malformed run stops
the comparison rather than silently dropping it. The first repeat of this
runner measured 19.2% and 18.9% less result text for Pi Native, consistent
with the earlier manual replay. These are not token or latency rankings.
