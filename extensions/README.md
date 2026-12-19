# Extensions

### Persistent goals

Use `/goal <objective>` or `/goal set <objective>` to start a goal. `/goal` opens the goal menu in the terminal.
Use `/goal status`, `/goal pause`, `/goal resume`, or `/goal clear` directly.
The footer shows the goal state and run count. `/goal status` also shows accumulated
tokens and estimated cost from provider usage. Goal state follows the session branch
and resumes when the session is reopened. The `goal_update` tool is active only
while a goal is running. Continuations use the selected model and can consume quota.
Missing usage is marked partial in the status totals.
Three consecutive reports of the same blocker stop the goal. Aborts, provider
errors, a missing selected model, or three runs without new progress evidence pause it for review.

TypeScript extensions for this Pi wrapper. `settings.json` selects the entry points.
Most entry points register commands and load their runtime on demand. Active tool definitions
and prompt guidelines can be model-visible; changes to that prefix can affect
prompt-cache reuse. Start a fresh session after changing prefix material.

## Usage

The freehand wrapper loads `superbash` by default. Use `/extension list` to see
additional optional extensions and `/extension on NAME` to load one for the
current session. `/media on` loads the viewer directly. `/piread`, `/piedit`,
and `/piwrite` load and activate their tools for the session. Loaded features
remain available until reload or session teardown. `/media off` hides its tool.
The permission gate remains opt-in through `/extension on permission-gate`.
Self-heal requests confirmation before running its startup synchronization.
Other configured features retain their existing commands such as `/browser on`,
`/pidx on`, `/workers`, and `/handoff`.
Session-history requests can enable pidx for that run. Use `/pidx on` to keep it enabled or `/pidx off` to disable automatic activation on that branch.

```bash
# auto-discovery: files here load on every pi session — no config needed
# manual / one-off load:
pi --extension ~/.pi/agent/extensions/permission-gate/index.ts
```

Edits take effect on the next session start (or via `/reload-runtime` if adopted — see candidates).

## Extensions

See [Codex architecture patterns in Pi-native](../docs/codex-architecture.md) for local operator commands and the headless RPC workflow.

> **Extensions vs packages:** Pi packages are declared in `settings.json` under `packages`. Package resources can add model-visible definitions. The current settings include modern-web-guidance with skills disabled. The former `pi-interactive-subagents` package is owned in-tree as `subagents/` below.

| Extension          | Role                                                                                                                                                                                                 | Hooks                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `pet/`             | `/pets` opens the companion picker. Starts hidden and animates only on request. No model-facing tools. | commands, agent/tool/UI lifecycle |
| `media-viewer/` | `/media on` loads the local image viewer for the session; `/media off` hides its tool. | commands, image tool |
| `chrome-devtools-mcp/` | `/browser` loads the browser proxy and bridge on request. The tool stays inactive until `/browser on`. | commands, browser tool |
| `permission-gate/` | Blocks rule-violating tool calls before execution, with corrective rule text (modules: `index` wiring, `anchor-guard`, `read-coverage`, `bash-cap`, `destructive`, `commitlint`, `toolchain`, `search-guard`, `output-scrub`, `config`) | `tool_call`, `tool_result`, `session_start`, `session_compact` |
| `subagents/`       | Interactive Rex subagents (vendored upstream at `c3e8b53`, patches folded in; spawning tools gated by default)                                                                                      | tools, commands, renderers                                                           |
| `superbash/`         | Native shell tool with no automatic built-in fallback; command and result contracts are covered by `tests/parity/superbash-parity.test.mjs`; bash-kind in permission-gate, so the H1 cap, R10, destructive analysis, and mutation tracking all apply | tools                                                                                |
| `piread/`         | Native read pipeline registered as its own tool (S6); Rust is the only executor (daemon → one-shot, no built-in rung), built-in `read` is blocked while registered (P1)                                                                                                       | tools                                                                                |
| `piedit/`         | Native edit pipeline registered as its own tool (S8); shares the guard's fuzzy-normalize match rules                                                                                                                               | tools                                                                                |
| `piwrite/`        | Native write pipeline registered as its own tool; default binary `bin/piwrite` (`PI_WRITE_BIN` overrides it), one-shot spawn with the content piped over stdin — never argv; built-in `write` is blocked while it is registered (P3) | tools                                                                                |
| `pidx/`           | Native session-log indexer registered as its own tool; compact per-session extracts, incremental over unchanged files                                                                                                               | tools                                                                                |
| `handoff/`         | `/handoff <goal>` — drafts a context-transfer prompt from Pi’s active context, honoring compaction and context edits, opens it in the editor, then opens a new session seeded with the draft; writes nothing to disk. Also offers a handoff once per session when the post-compaction user-turn budget reaches the cadence limit (shared definition in `permission-gate/cadence.ts`, default 120; `HANDOFF_TURN_LIMIT` overrides; pre-fills `/handoff <goal>` capped at five words)               | `agent_settled`, `session_start`, command                                                                              |
| `session-inspection/` | Local operator commands for context, worktrees, lessons, and web drafts. Ships no model-facing tools. | commands |
| `operator-ui/` | `/commands` finds installed commands and examples and drafts the selection in the composer. | commands, agent/tool/UI lifecycle |
| `shared/` | Shared local report rendering used by operator commands. No model-facing tools. | library |
| `tool-errors/` | Records finalized tool and provider failures in separate local ledgers without storing raw payloads. | tool and message lifecycle |
| `self-heal/` | On `session_start` runs `scripts/sync-agent-bin.mjs` so the shell PATH pin, native binaries, and the PCRE2 `rg` stay correct after a pull, a pi update, or a fresh machine. Idempotent, never compiles, never throws, silent when healthy | session_start |

### Tool-backing env vars

| Var | Purpose |
| --- | --- |
| `PI_READ_BIN` / `PI_EDIT_BIN` / `PI_WRITE_BIN` / `SUPERBASH_BIN` / `PI_PIDX_BIN` | Override the native binary path (`bin/<tool>` by default). Used by tests to point an extension at a throwaway binary; also non-standard installs. |
| `PI_SUBAGENT_EXTRA_EXTENSIONS` | Colon-separated extension paths re-enabled inside sandboxed subagent spawns (default re-enables the `permission-gate` extension directory; a `.ts` suffix silently drops the gate). Set by the orchestrator, not the user. |
| `PI_SESSION_ID` / `PI_SESSION_FILE` / `PI_PROVIDER` / `PI_MODEL` / `PI_REASONING_LEVEL` | Session context keys injected by pi and forwarded to native-tool child processes so commands see the same `PI_*` context (see `extensions/superbash/index.ts`). |
| `PI_CODING_AGENT_DIR` | Overrides the agent config directory (`~/.pi/agent` by default). |
| `PI_PIDX_MAX_INLINE` | Inline extract cap for `pidx` output (default 2000 chars; larger output is written to a file and referenced by pointer). |
| `PI_PIDX_FORCE_CONFIRM` | Test-only opt-out for `pidx`'s `force` confirmation; set to `1` to let `force: true` proceed without `"confirm"`. |

## `permission-gate/` — rule catalog

Single `tool_call` interceptor; one handler, deterministic order (edit → read → write → bash). Every block carries a rule-family prefix (`Anchor Guard:`, `Token Economy (…)`) so transcripts and logs stay greppable and the model gets precise corrective text. Block reasons are capped ≈200 chars — pointer + fix, no prose (2026-10-06 diet: session audit showed 90% one-shot recovery needs the pointer, not the words, and every block text rides the prefix ~2.6× for the rest of the session). Reader blocks name the direct `piread` call, not a shell retry. Duplicate-read blocks distinguish earlier results from pending reads. Anchor Guard keeps a trimmed ≤8-line snippet on an anchor miss.

### Configuring rules

Rule severities are configured in [`config.json`](permission-gate/config.json). Commit-message lint and
destructive consent retain their `error` floor. Keys are
descriptive (`rerunGuard`), not the terse source ID (`R10`); `loader.ts` → `RULE_IDS` maps the two and is the
single place they meet. Scalar knobs (`outputCap`, `confirm`) live beside the switches.

```json
{ "rules": { "rerunGuard": false } }
```

One-off override without editing a tracked file — the key in SCREAMING_SNAKE_CASE with a `PGATE_` prefix:

```sh
PGATE_RERUN_GUARD=0 pi        # disable just the re-run guard for this run
```

Precedence is env > `config.json` > default, and the default is **every rule on**. A missing, unreadable, or
malformed config, or a key with no matching rule (a typo like `toolchainPnmp`), is reported on stderr and the
rule stays on — enforcement never silently weakens. `rules` entries accept either the key (`editRegionGuard`)
or its rule ID (`AG2`, the cross-reference used in the table below); env overrides stay key-named.
`tests/gate/config.test.mjs` pins all of this, including
that every config key has a row in the table below.

### `/yolo` — session bypass of per-action asks

`/yolo` (no args toggles; `on`/`off` explicit) suspends preference and hygiene rules for the current
session and skips consent for plain dependency installs and adds in the top-level session. Deletion, uninstall, detected git
history or working-tree discard, protected targets, and other flagged or ambiguous commands still require
consent. Commit lint and the gate-tree veto still apply. Fix the commit message or the files and checks
reported by a pre-commit hook, then retry the commit normally; `/yolo` does not disable git hooks.
Output caps and scrubbing stay on. `/yolo off` restores the prior severities; a new session starts with the bypass off.

### Destructive operation consent

The gate validates a recognized invocation before presenting a single interactive decision. Review the
complete escaped command or file input, working directory, triggering actions, and known targets. Press `Y`
to allow the reviewed invocation or `Esc` to cancel. A second invocation needs its own decision, even in the same batch. Chat text, attachments, slash aliases in text,
previous decisions, and project trust do not approve tool calls. A decline, timeout, cancellation, stale
input/target, or preview that does not fit blocks the invocation. RPC, print mode, and unattended workers
cannot approve: make the decision in an interactive Pi run or perform the operation directly.

The gate rechecks the reviewed inputs and known target identity at dispatch. Shell detection is not a
sandbox or a guarantee about unrecognized targets or concurrent changes after dispatch. Model tools cannot
approve writes to the gate's own tree.

### Project trust — handled natively by pi

Pi owns the startup trust prompt and its `trust.json` store. The shipped `"defaultProjectTrust": "ask"`
prompts interactively for unfamiliar projects with trust-requiring resources. Remembered decisions still
apply, and projects without those resources get no new prompt. In unattended mode, an unfamiliar project
cannot load those resources unless explicitly trusted. On managed Pi 1.10.0, use `--approve` or
`--no-approve` to override project trust for that run without changing the stored decision.

These flags govern startup resources, not tool permissions. The permission gate does not handle the
`project_trust` event. Verification: `tests/gate/project-trust-native.test.mjs` and the offline managed-host
matrix (`python3 tests/gate/project-trust-managed.py` with Node 24 on `PATH`).

### Managing the destructive command list (1a)

The H2 confirm set is data, not regex surgery: each command family is an entry with a stable id in
[`destructive.ts`](permission-gate/rules/destructive.ts) (`CONFIRM_SET`). Manage it from `config.json` without
touching code — the change applies everywhere the set is judged (bash tool_call, wrapped payloads, R10
mutation tracking):

```json
{ "destructive": { "remove": ["brew-install"], "extra": [{ "id": "docker-rm", "pattern": "docker\\s+rm\\b" }] } }
```

Fail-closed, same as the switches: unknown remove ids and malformed extra patterns are reported on stderr
and skipped; the built-in set never widens or narrows unexpectedly. Extra patterns are anchored to command
position exactly like the built-ins. Entry ids are stable API — treat renaming one as a breaking change for
any config that removes it.

### Rule catalog

| Rule            | Scope             | Blocks / does                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AG (`Anchor Guard:`) | edit         | `oldText` not found (exact + fuzzy normalization), non-unique anchor (reports line numbers), intra-call overlap of exact-matched anchors; 2nd+ miss on one file in a user turn appends a loop-break hint (`miss N on this file this turn — piread the exact target lines, then resend once`)                                                                                                                                                                                                        |
| AG2 (`editRegionGuard`) | edit      | the AG sub-check that an edit's target lines were themselves read; `PGATE_EDIT_REGION_GUARD=0` (or `rules.editRegionGuard: "off"`) downgrades it to Claude-Code parity — path read this session suffices, never-read still blocks |
| WB (`writeBindingGuard`) | write     | overwrite of an existing file binds like an edit: never-read this session, stat drift, or hash drift since the certified read — `"warn"` (shipped) notes the write result, `"error"` blocks with a re-read fix, `"off"` skips binding entirely — and while WB's configured severity is off the WC overwrite confirm takes over (a piwrite overwrite of an existing file confirms through the destructive ladder); with WB configured active at any severity the WC overwrite confirm stands down — read-backed overwrites pass silently, and yolo does not resurrect the fallback. `PGATE_WRITE_BINDING_GUARD=0` for one-offs |
| R1              | read              | any re-read whose requested window is fully covered by the session's in-context span union — read results (actual returned lines), edit-result spans (exact-match anchors, pre-edit-stat verified), whole file after `write`/images, prompt `@file` injections; partial overlap passes; freshness = mtime+size snapshot per certified path; resets on `session_compact` and failed edits                            |
| R1x (`reReadConsume`) | read              | partial-overlap re-read (2026-10-26 revival): ≥50% of a read's rendered lines already certified and stat-fresh — `warn` (default) appends a non-blocking note to the read's result; `error` (`PGATE_RE_READ_CONSUME=2`) blocks at call time on the requested window, including same-batch sibling reads of the same path; `off` disables. Threshold: 2026-10-26 audit, 149 avoidable re-reads/wk at 50% vs 94 at 70%                                                                 |
| R1b             | read              | whole-file (no-limit) or ≥500-line-window read of a >10KB file — blocked with a targeted-window fix                                                                                                                                                                                                                                                                                                                   |
| R1c             | read              | a ≥100-line window on a path no search command (`rg`/`grep`/`fd`/`find`/`ag`/`ack`) named this session, with no prior coverage — blocked with the search to run; narrower windows, whole-file reads (R1b) and already-searched paths pass                                                                                             |
| H1 (cap)        | bash              | non-blocking: output capped at 40 lines / 2KB UTF-8 (failing commands too); oversized first line truncated head+tail; full output spilled to `$TMPDIR/pgate-spill` with a pointer                                                                                                                                                                                                                                  |
| H1b (cap)       | read              | non-blocking: a `read`/`piread` result over 300 lines / 8KB is truncated to its head and the full text spilled to `$TMPDIR/pgate-spill` with a pointer — reads had no post-cap before, so a wide window rode into context whole (audit: piread p90 8.5KB, max 40KB)                                                                                                                                                |
| OS (outputScrub) | bash              | lossless-or-labeled compaction before the H1 cap: ANSI stripped, passing-test floods collapse to a counted summary (failures always kept verbatim), build spam keeps errors/warnings plus head/tail anchors with an elision note; never touches read results, block messages, or structuredContent; full post-scrub text still spills via H1 |
| H2              | bash/edit/write   | One interactive decision for each detected destructive shell invocation or protected/confinement file operation. Bash families use `CONFIRM_SET` (configure `destructive.remove`/`extra`); explicit detector configuration is not approval. `/yolo` only waives H2 for plain dependency installs and adds. |
| R9              | bash              | `git commit -m <msg>` (env prefixes and git global flags normalized first; heredoc bodies extracted) against the commitlint conventional pattern — header form/length, subject case, body line length                                                                                                                                                                                                               |
| R10             | bash              | identical re-run (same full command, fd-merges/whitespace normalized) ≤10 min after its last successful run with no intervening edit/write/mutating-bash (git add/commit/push/pull/…, rm/mv/cp/mkdir/touch, npm/pnpm ci, build scripts, file redirects) — watchers and failed-run retries exempt; cleared on `session_compact`                                                                                      |
| R11             | bash              | ≥5 consecutive tool failures with no landed mutation since the streak began (the `mutationSeq` snapshot, not the raw count) — the next shell call is blocked; a red-green cycle edits between failing runs, so it never arms. The streak crosses user turns (2026-11-17: a turn-bound counter never reached 5 in the sessions that needed it); only a non-error result or a landed mutation clears it. Shared with LG1's 3-error note                |
| PH1             | all               | advisory only, never blocks: labels the turn's stage (exploring → editing → verifying → recovering) and attaches one "recovering" note per turn when a verify-family command fails right after an edit. Skipped when the result is already at H1's 40-line / 2 KB budget, so the cap still wins |
| RB              | bash              | verbatim re-send of a just-blocked command escalates with a dedicated reason (never armed for the H2 family)
| TC1             | bash              | `npm`/`npx`/`yarn` in a repo that pins pnpm (`packageManager`, `pnpm-lock.yaml`), except read-only `npm view` — use `pnpm run`/`exec`/`dlx`; lockfile and engine drift caused 7 failed runs                                                                                           |
| TC2             | bash              | a node-family binary (`node`/`npm`/`npx`/`pnpm`/`yarn`/`bun`/`tsx`/`ts-node`) whose interpreter misses an exact `x.y.z` Node pin (`.nvmrc`/`engines`) — prefix `nvm use <pin> &&`; ranges and major-only pins stay advisory, so the harness root pin (`24`) never self-blocks |                                                                                                                                                                                                                                                                                                        |
| P1              | read              | built-in `read` of a text file is blocked while piread is registered — use `piread`; a user who wants the built-in sets the `nativeReadFirst` rule to `off` (or does not load the extension) |                                                                                                                                                                                                                                                                        |
| P2              | bash              | built-in `bash` is blocked while superbash is registered — use `superbash` (same schema and bash-kind rules; no built-in fallback); a user who wants the built-in sets the `nativeBashFirst` rule to `off` (or does not load the extension) |                                                                                                                                                                                                                                                        |
| P3              | write             | built-in `write` is blocked while piwrite is registered — use `piwrite` (same schema); a user who wants the built-in sets the `nativeWriteFirst` rule to `off` (or does not load the extension) |
| SS1             | search            | recursive `grep`/`rg` with no path or glob scope — scope it to a path (`rg PATTERN path/`) instead of crawling the tree                                                                                                                                                                                                                                                                                             |
| SS2             | search            | a grep segment reached mid-pipe (`… | grep …`, or a `grep … | head` tail) — use `rg PATTERN path/`, which is a single Rust process                                                                                                                                                                                                                        |
| SS3             | search            | a `find`-headed segment — use `fd PATTERN path/` instead (`fd` is the harness default; `find` is an error-only fallback)                                                                                                                                                                                                                                  |
| SS4             | search            | an `rg` segment carrying `-r`/`--replace` — that flag is display substitution, not recursion (`rg` recurses by default); drop it and keep `rg PATTERN path/`                                                                                                                                                                                                                                                          |
| PB1             | search            | `grep -P` on darwin (BSD grep lacks PCRE) — use `rg -P` (built with PCRE2) or `grep -E`                                                                                                                                                                                                                                                                                                                             |
| (removed)        | read/search       | node_modules fully allowed (2026-10-18) — read/grep/inspect freely; SS1 scope rule still applies                                                                                                                                                                                                                                                                    |
| CN              | all tools         | cadence nudge, non-blocking: appended to a tool_result at ~120 user turns / ~150K context tokens; resets on compaction                                                                                                                                                                                                                                                                                              |
| LG1             | edit/write/bash   | loop guard (non-blocking note + one-shot block): note rides the tool_result at the 4th landed same-path edit/write in a user turn; the 7th arms a one-shot block of that path's next mutation ("summarize, then ask the user"); 3 consecutive tool errors note once; counters reset per user turn and on compaction. Calibrated on 2026-10-19..26 session evidence: worst churn was task.md ×9 / index.ts ×8 in single turns, while error streaks never exceeded 3 |
| SE1 (`errorSwallow`) | bash | warn tier, non-blocking: an error-swallow tail (`\|\| true`) rides the tool_result as a note — a swallowed failure hides the real error from the loop; the edit pipeline and exit codes stay authoritative |
| SE2 (`readerBypass`) | bash | error tier: a read-position `cat`/`sed -n`/`head`/`tail` reading a file window blocks; the reason points to `piread` (`offset`/`limit` for a range, `hits` for a search with context). The generic reason also names the separate `outline --show` shell command for a unit. Not a read: pipeline stages (`cmd \| head`), stdin readers, `tail -f`, and writer shapes (`cat > f`, `cat a b > c`, `sed -n 1,5p f > g`) |
| TE1 (`tokenEconomy`) | all tools | batching nudge, non-blocking: a note rides the tool_result of the 5th consecutive single-call assistant turn ("batch independent calls in one turn"); a batched (multi-call) turn resets the streak; resets on session start and compaction |
| SS4             | search            | an `rg` segment carrying `-r`/`--replace` — that flag is display substitution, not recursion (`rg` recurses by default), so `rg -rn foo f` substitutes into the matches instead of numbering lines; drop it and keep `rg -n PATTERN path/`                                                                                                                                                                                                                                    |
| VC (`bashViewCredit`) | bash | warn tier (severity inert — any non-`off` value enables): the printed, H1-visible lines of a mappable single-file view command (`head`/`tail`/`sed -n N,Mp`/`cat`: one segment, one file operand, numeric ranges, no pipes/redirects/other flags) certify read spans in the coverage model; `tail -n K` maps through the current file line count (≤ hash cap); error results credit nothing (2026-10-29, Claude Code parity) |

State (per extension instance): `coverage` (path → merged span union + last kind + stat snapshot), `pendingEdits`, `pendingReads` drive R1; `pendingBash`/`lastBashRun` plus a `mutationSeq` counter (edit/write/mutating bash) drive R10. A failed edit drops coverage; `session_compact` clears everything; `session_start` hydrates coverage by replaying the prior branch's read/write entries (entry-timestamp freshness: a file changed after the replayed read certifies nothing). Fuzzy matching mirrors edit-diff.js `normalizeForFuzzyMatch` so the guard and the tool agree on what "matches"; a call with any fuzzy anchor drops the path's coverage instead of certifying line math that skipped it. Anchor validation runs before coverage registration, so a blocked edit never enters the map.

- **One file per extension**, `export default function (pi: ExtensionAPI)` — per [pi conventions](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md); use a directory + nearby `package.json` only for multi-file implementations with deps.
- **Naming**: kebab-case, function-descriptive. Note this harness's `permission-gate/` _blocks unconditionally_ — upstream's same-named example _confirms_ instead, so the planned commit/push confirmation gate is named `commit-gate.ts`.
- **No npm dependencies in extensions** — Node stdlib + `@earendil-works/pi-coding-agent` only. If a runtime dep is ever needed, the pi-native way is `pi install npm:<pkg>` (declares it in `settings.json` → `packages`, installs under `~/.pi/agent/npm`) — _not_ the root `package.json`. The root `package.json` holds repo tooling (husky/commitlint) plus typecheck/test-resolution devDeps (`typescript`, `@types/node`, `@sinclair/typebox`) — nothing pi loads at runtime. The `@earendil-works/pi-coding-agent` + `pi-tui` types resolve via `scripts/link-pi.mjs` symlinks to the global install (`npm run typecheck`).
- **Portability (macOS + Linux)**: paths via `os.homedir()` / `~`; no absolute user paths; no OS-only commands.
- Machine-local, gitignored, auto-regenerated: `bin/` (pi downloads arch-correct binaries), `npm/` (pi-managed installs).

## Verifying changes

- Strict typecheck against the installed package's types (`npx tsc --noEmit --strict` with a `paths` mapping to the global `@earendil-works/pi-coding-agent/dist/index.d.ts` — the global path is machine-specific).
- `permission-gate` fixture test: `node tests/gate/runner.test.mjs` — 319 black-box cases through a stubbed ExtensionAPI (exit 0 = pass; preflight symlinks the global package into the gitignored root `node_modules`).
- `node tests/tools/audit/block-recovery.mjs` — re-measures what the model does after blocks (families, message sizes, one-shot recovery) over logged sessions; exits 1 below 85% recovery on a ≥10-block sample. Run after every permission-gate change.
- `npm run doc:check` must exit 0 (validates every command/path this README declares).
- Restart pi to load changes; watch the first few tool calls — a misfiring rule shows up immediately as a block.

## Adding a new extension

1. kebab-case function-descriptive name (see Conventions); decide blocking vs confirming semantics first.
2. `export default function (pi: ExtensionAPI)`; stateless unless the design demands state.
3. No deps; portable paths; failures must never break the agent loop.
4. If it blocks tool calls, use a stable reason prefix (`<Family>:`) — it lands in transcripts, telemetry, and audits.
5. Update this README (table + a section if non-trivial) and `CHANGELOG.md`; restart the session to load.

## Adoption candidates (from upstream, ranked)

| Candidate                                              | Source                                                                                               | Why                                                                                                            |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `commit-gate.ts` (adapt upstream `permission-gate.ts`) | [upstream](https://github.com/earendil-works/pi/tree/main/packages/coding-agent/examples/extensions) | Encode AGENTS.md Safety: ask before install/destructive (commit/push removed 2026-10-11) — `ctx.ui.confirm` with UI, block headless |
| new `portability-guard.ts`                             | no upstream twin — model on `permission-gate.ts`                                                     | Block `sed -i` (no `''`), `stat -c/-f`, `grep -P` (AGENTS.md cross-platform rule)                              |
| `session-name.ts`                                      | upstream                                                                                             | Named sessions improve `sessions/**/*.jsonl` audits                                                            |
| `notify.ts`                                            | upstream                                                                                             | OSC 777 turn-complete desktop notifications                                                                    |
| `reload-runtime.ts`                                    | upstream                                                                                             | Hot-reload extensions after editing guards, without restarting                                                 |

## Upstream references

- Examples: <https://github.com/earendil-works/pi/tree/main/packages/coding-agent/examples/extensions>
- Extension docs: <https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md>
- Pi packages (`pi install`): <https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/packages.md>
