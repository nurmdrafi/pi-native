# Harness-watch — the self-healing loop for the whole harness

Invariant: every harness error/warn/incident is evidence. The loop turns each
into a fix, a standing rule, or a revert — never silence. A block teaches one
call; a standing rule with condition, action, and why prevents the class
(AGENTS.md "Instruction rules").

## Find project instruction files

Run the context inventory from the target project directory:

    node ~/.pi/agent/scripts/context-files.mjs --cwd "$PWD"

It reports the files Pi would load under its default discovery rules, in
injection order, with byte counts but no contents. Use the session's actual
working directory and override `--agent-dir` if the launch did. This is a
current disk inventory, not a reconstruction of older prompts. It does not
include system or append prompts, extension injection, or a session started
with context-file loading disabled. No project or global context is changed.

## Live Pi errors (no session scan)

In a standard interactive Pi session, run `/extension on tool-errors` before
reproducing a failure. The extension is opt-in for that session: the files can
exist from other sessions even when the current session is not logging. For
failures that occurred before logging was enabled, check the session transcript.

The extension creates these private, gitignored files under `.cache/errors/`
as errors occur:

- `tool.ndjson`: finalized failed calls from built-in, native, and extension
  tools, including nested calls, gate blocks, and validation failures. Each
  line contains `ts`, `tool`, `kind`, and optional fixed `reason` or shell `exitCode`.
  Unknown tool error shapes are counted as `other`.
- `provider.ndjson`: finalized assistant responses that ended in error,
  including attempts before a successful retry. Each line contains `ts` and
  `kind` (`model_response_error`). Cancellations are not counted here, and a
  failed response does not prove the provider caused the failure.

Raw arguments, paths, prompts, error messages, and output are not stored.
This extension does not capture startup, internal session, or process errors
that Pi does not expose through these hooks. It does not scan or backfill
sessions.

Each scope file is append-only and grows without an automatic cap, rotation,
expiration, or deletion. Existing `.cache/tool-errors/events.ndjson` and
`events.previous.ndjson` are left untouched and are not imported. If you need
combined history, stop all writers first, make private backups, and verify the
merged records before considering removal of either original.

Restricted subagents load the same passive logger on new launches by
default. Custom child extension overrides must include it explicitly to
count those workers. Existing workers are not changed until relaunched.

Use `/reload` in each running Pi instance that auto-discovers the extension,
or restart if reload is unavailable. Until then, old instances still write
and rotate the old tool ledger. For local tool triage, run:

```sh
jq -rs 'group_by([.tool,.kind])[] | [length, .[0].tool, .[0].kind] | @tsv' .cache/errors/tool.ndjson
```

New tool entries distinguish Chrome debug setup, profile access, pending
approval, and bridge exits without recording tab information. Browser
approval denials stay under `gate_rejection`. Shell entries prefer the
runner's numeric exit status and recognize final timeout/abort notices.
Historical entries are not reclassified. Fixed reader and editor reasons
distinguish mixed read modes, missing batch anchors, missing single anchors,
and dependent edits without storing request data. Compare the live ledger
with saved tool results when investigating recurrence: running sessions may
not have loaded the same logger, and neither source alone proves a retry
succeeded.

The watcher below remains available for historical audits and task tracking.
For newly harvested session events it separates shell command exits, timeouts,
and cancellations from unclassified tool failures. Quiet direct `rg` or `grep`
searches that exit 1 and explicit cancellations remain visible in the event
ledger but do not open repair tasks. Other non-zero exits stay actionable;
an exit status alone is not evidence that the shell runner is broken. Trailing gate notices are not part of the command receipt.


## Sources → classes → actions

| Source | Harvests | Classes |
|--------|----------|---------|
| `gate` | permission-gate blocks/warns from session logs | misfire, contradiction, rule-gap, watch |
| `tool` | non-gate tool failures (recurring shape) | rule-gap, watch |
| `lesson` | new `lessons/harness.ndjson` records | lesson |
| `suite` | test failures (`--suite-log FILE` or `--with-suite`) | test-fail |

| Condition | Class | Action |
|-----------|-------|--------|
| gate block on a read-only command head | misfire | regression test + judge fix |
| gate block on a shape [AGENTS.md](../AGENTS.md), the superbash prompt guidelines (`extensions/superbash/index.ts`), or scout mandates verbatim (a literal named only inside a prohibition line is not a mandate) | contradiction | carve gate or fix doc + canary test |
| same source:id+shape recurs ≥3 | rule-gap | invariant line in AGENTS.md or the owning tool's prompt guidelines |
| new lesson record | lesson | fix/doc/test that retires it |
| suite failure | test-fail | suite green (or flake fix) closes it |
| anything else | watch | tracked in events, no task |

## Two halves

| Half | What | Where |
|------|------|-------|
| Deterministic sentinel | harvest, classify, ledgers, metrics, status | `scripts/harness-watch.mjs` |
| Judgement | reproduce, fix via TDD, commit, monitor, revert | `prompts/harness-watch.md` (`/harness-watch`) |

The sentinel never edits code or git. The repair session never harvests by
hand — it reads the ledgers, so evidence and action cannot drift.

## Commands

    npm run harness:watch              # one harvest pass (cron-able)
    npm run harness:watch -- --daemon  # always-on: fs.watch sessions + lessons, 2 s debounce
    npm run harness:status             # health snapshot from the ledgers
    node scripts/harness-watch.mjs --with-suite        # full-suite check + gate:eval (persists eval:* metrics)
    node scripts/harness-watch.mjs --suite-log FILE    # parse an existing test log

Suggested wiring (machine schedulers stay out of the repo):

    # sentinel (launchd/cron) — keep the queue fresh within seconds
    cd "$HOME/.pi/agent" && node scripts/harness-watch.mjs --daemon >> "$HOME/.pi/agent/.cache/harness-watch/daemon.log" 2>&1
    # nightly suite evidence
    23 3 * * * cd "$HOME/.pi/agent" && node scripts/harness-watch.mjs --with-suite >> "$HOME/.pi/agent/.cache/harness-watch/cron.log" 2>&1

Repair runs on demand: open a session and invoke `/harness-watch`.

## Ledgers (`~/.pi/agent/.cache/harness-watch/`, append-only NDJSON)

- `events.ndjson` — one record per event, deduped by session+call; command
  text reduced to a ≤64c head — secrets never persist.
- `tasks.ndjson` — one record per task state change; latest per key wins;
  `open → fixed(sha) → reverted(sha)`; a fixed task reopens on recurrence.
- `metrics.ndjson` — per run per source:id:kind counts, plus `eval:<name>`
  records from each gate:eval run (manual or nightly `--with-suite`): one
  `{ts,key,n}` per scalar of the final metrics object, so series like
  `eval:pre_edit_read_rate` accumulate; the revert check diffs these across a
  fix commit's date.
- `state.json` — cursors: session files (mtime) and lessons (ts).

## Revert policy

A fix is judged by recurrence, not by its tests: if `metrics.ndjson` shows
the source:id still firing a week after the fix commit, the fix was wrong
for the real distribution — `git revert` the recorded sha (only shas this
loop recorded; never reset/clean), reopen the task, and record why.
