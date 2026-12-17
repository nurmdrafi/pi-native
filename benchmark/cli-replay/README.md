# Local CLI replay

Run the installed Claude Code binary on three throwaway bugfix projects:

```sh
node benchmark/cli-replay/claude.mjs /absolute/path/to/claude bugfix/t1
node benchmark/cli-replay/claude.mjs /absolute/path/to/claude bugfix/t2
node benchmark/cli-replay/claude.mjs /absolute/path/to/claude bugfix/t3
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
node benchmark/cli-replay/pi-native.mjs bugfix/t3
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

This runs all three tasks, alternates which harness starts the pair, validates the
same three grader checks and the expected tool sequence, and prints medians
for text delivered to the scripted provider. A failed or malformed run stops
the comparison rather than silently dropping it. These are not token or latency rankings.

The third fixture targets a different boundary: both tools read only lines
19–27 of the same source file, make two fixes within those lines, and run
the same tests. With three paired runs per fixture (9/9 verified on each
CLI), results were:

| Fixture | Pi Native median total bytes | Claude Code median total bytes |
| --- | ---: | ---: |
| Pagination (full read) | 652 | 809 |
| String search (full read) | 675 | 828 |
| Timing (bounded read) | 689 | 729 |

The bounded workflow was 5.5% smaller in total for Pi Native, but its **read
response alone was larger** (325 vs 300 bytes). Both returned exactly
273 bytes of file content. Claude added 27 bytes of line-number prefixes;
Pi Native added 52 bytes stating that five lines remained and that the
next offset was 28. The 25-byte gap is metadata, not extra file content.
The continuation remains intact to preserve the existing reader contract.
The fixtures use prescribed calls and measure result text only.

## Four-way offline CLI front door

See [raw samples and versions](../runs/cli-frontdoor-macos.json). Run
`python3 benchmark/cli-replay/frontdoor.py --node /path/node --pi /path/pi --omp /path/omp --claude /path/claude --codex /path/codex --pairs 20`.
Each executable ran `--version` and `--help`, with three warmups, rotated order,
and fresh or reused temporary homes under a common network-denied sandbox.
Fresh home is not cold OS cache. The Pi row measures the Pi executable used
by this harness, not loading pi-native extensions or running an agent.
On fresh homes, help median was 146.391 ms for Pi, 13.476 ms for OMP,
22.684 ms for Claude Code and 16.779 ms for Codex. Reused-home Pi help was
106.769 ms. All arms completed. Antigravity GUI has no equivalent row.
This separates front-door launch cost from tool workflows and provider time.

## Pi startup phases and cache isolation

The macOS benchmark uses a scripted provider with outbound network denied. It
checks the active tools, gate registration, and completed response. No model
or tool executes. It separates first-request time from gate load and registration.

    node benchmark/cli-replay/startup-isolation.mjs 15
    node benchmark/cli-replay/startup-isolation.mjs 15 --compare-jiti-cache

The second command holds Node's compile cache warm in both arms and varies
reuse of the temporary directory backing Jiti's transform cache. It rejects
an empty Jiti cache. Both arms use a fresh home and agent directory.

For an entry-file A/B, place a baseline next to the current gate entry so
relative imports resolve, and pass 15 --compare-gate /absolute/path/to/baseline.ts.
This preserves the dependency tree; it does not restore older dependencies.

Use --compare-node-cache with an optional JavaScript Pi CLI entry (a symlink
is fine) to hold Jiti warm and compare an unset Node compile cache against a
reused one. Run the benchmark with the exact Node binary you want to measure.
Example on a shell where the installed Pi entry is on PATH:

    node benchmark/cli-replay/startup-isolation.mjs 15 --compare-node-cache "$(command -v pi)"

### Warm startup attribution

Run the installed Pi with a shared warm TypeScript transform cache, no
Node compile cache, and an offline first-response fixture:

`node benchmark/cli-replay/startup-isolation.mjs 15 --warm-loadout /absolute/path/to/pi`

The loadout experiment compares host-only, built-in tools, four native
tools, those native tools with the gate, and the same gated loadout with
the pidx command registered but its tool inactive. These are scratch
profiles, not changes to normal Pi configuration. See the
[Office Mac measurements](../runs/pi-startup-phases-office-2026-12-17.md#warm-loadout-attribution).

Routine warm comparisons load the gate directly. To isolate lifecycle timing
from the cost of the measurement itself, use
`node benchmark/cli-replay/startup-isolation.mjs 15 --compare-gate-wrapper /absolute/path/to/pi`.
This mode compares direct loading with reused and freshly generated timing
wrappers and reports observed session-start and before-agent-start timings.

### Saved-build model replay fixture

Run `node --test tests/tools/bench/shell-guidance-fixture.test.mjs` for
the offline check. It writes only a synthetic log and routes reads through
the registered native reader. Paths outside the fixture and all shell
commands remain unavailable. The replay tracks whether the diagnostic was
actually seen, not just whether the model called a reader.

The separate `shell-guidance-luna.mjs` live runner requires explicit
approval for its pinned Luna model and budget. It labels this fixture
`native-piread-v2`; the original synthetic-stub pilot is not a comparable
baseline for token totals.
