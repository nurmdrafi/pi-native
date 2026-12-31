# Reuse the Pi usage and latency audits

The scripts use Python 3.9+ and the standard library. They read local Pi logs and run local fixtures only; they do not start model sessions or contact a provider.

From the repo root, set `END` to the exclusive end of the window in ISO 8601 with a UTC offset (for example `2026-12-02T17:00:43+06:00`), then run:

```sh
private=$(mktemp -d)
python3 scripts/pi-usage-audit/report.py --end "$END" --out "$private/usage"
python3 scripts/harness-latency-offline.py history --end "$END" > "$private/latency.json"
python3 scripts/harness-latency-offline.py fixtures --repeat 3 > "$private/fixtures.json"
```

The first two commands default to `~/.pi/agent/sessions`; pass `--sessions` to use a different session root. `report.py` summarizes seven days of usage, calls, and context, and writes `session-table.md`. Use `audit.py` directly to skip the optional report diagnostics. Outputs may contain working-directory and raw session-file references; keep them outside this repo and private. The usage auditor rejects output within this repo or the log tree.

For periodic monitoring, use the same counters without writing a report or
including private identifiers:

```sh
python3 scripts/pi-usage-audit/audit.py --end "$END" --fresh-only --summary-json
```

Add `--start "$START"` in aggregate mode to select a nonoverlapping window instead
of the default seven days. Both time bounds need an offset. The start is inclusive,
and the end is exclusive. With `--fresh-only`, each included session must also
start inside the window.

The command prints one JSON object with aggregate token use, tool counts, and
indicators such as exact retries and long unranged reads. Each tool's
`retriesAfterError` counts repeated identical calls after a logged error; it
does not establish whether the retry was necessary. It omits model names,
paths, session IDs, arguments, and result text. Names outside the known tool
list are combined under `other`. `browserActions` breaks out common Chrome
operations without including URLs, selectors, scripts, or page contents.
Other operations are grouped under `other`; unpaired results use `unmatched`.
Browser actions also report UTF-8 result bytes, which can differ from character counts.
`browserClickFollowups` counts successful clicks, explicit `includeSnapshot`
requests, and the first subsequent browser call on that tab before the next
user message. Calls in one assistant batch use `mixedBatch` when they share a
tab; `unobserved` means no qualifying follow-up was logged in the window.
These counts do not say whether a click worked in the application or whether a
follow-up was necessary.

The subagents summary counts dispatch and follow-up attempts, logged guard
suppressions, acknowledgments, and missing in-window results. A repeat is the
same dispatch arguments, or the same trimmed follow-up recipient and message,
logged less than five minutes after the previous identical attempt in the same
session without an intervening user message. An attempt can be legitimate; an
explicit suppression shows what the guard actually blocked. The `repeatResults`
breakdown links outcomes to the exact repeated call, including logs without a
matched result. An acknowledged repeat does not prove redundant work. Compare the number
of sessions with worker calls before drawing conclusions from the repeat rate.
No worker names, assignments, or messages are printed.
Text characters and image counts are workload signals, not a way to attribute
mixed-turn billing to an individual browser action. Character counts
measure visible output size, not billed tokens. Use `--out` separately
for the full private report.

Browser `clipped` recognizes the bridge's standalone line/byte cap footer.
Older auditors missed that footer; recount both comparison windows using
the same audit revision. `take_screenshot.calls` counts screenshot operations.
`images` counts only inline result blocks, not files saved locally or images
opened later through a different tool.

For a rule rollout, rerun the usage audit with `--fresh-only` on both windows to compare sessions that started inside their respective windows. The default still reports all in-window activity. `weekly.jsonl` records the active fresh and nonfresh file counts (absent counters mean zero). The filter uses header time as a proxy for loaded instructions; it does not verify which instructions were actually used.

Historical latency comes from recorded event durations. Fixture timings only cover local operations; neither establishes model adherence or end-to-end task latency.

The shellOutput summary combines bash and superbash into fixed command classes
such as search, Git diff/show, build, and test. Each reports calls, results,
UTF-8 bytes, clipping markers, errors, results of at least 1,500 bytes, and
identical calls after a recorded error. Explicit modes separately count
simple Git summaries and path-scoped patches, and rg file-only and
matched-text commands. Compound commands can contribute to class totals
without counting as an explicit mode. A mode count is not proof the output
was sufficient, and bytes are not billed tokens. No command text or output
is emitted by these counters.

Use the byExplicitMode breakdown to compare output bytes, clipping, and
large-result counts for the recognized modes. Mode results must match an
in-window call. The audit recognizes common Git global flags and paths to
ripgrep, skips ripgrep option values, and conservatively leaves compound or
unfamiliar shell forms without a mode. Use the same audit revision on both
sides of a comparison.

`searchRecovery` counts simple successful `superbash` searches using
`rg` that logged a `fullOutputPath` in result details. In the same session
and user turn, within five minutes, it counts bounded `piread` calls on
that exact path, their non-error results, and exact search-command repeats.
`pagedSearches` and `rerunSearches` count distinct saved results; they can
overlap. It does not open saved files, infer reruns from modified commands,
or prove that a successful read restored all requested evidence. No saved
paths, commands, or result text are reported.

`searchRecovery.compoundSearchLike` applies the same checks separately
to commands the shell classifier labels search-like but cannot safely
parse as simple commands. These can be pipelines or mixed commands; the
counts do not describe pure `rg` workloads or prove why they were repeated.
`failedWithReceipt` counts saved error results separately in both groups;
they are not counted as successful recovery opportunities.

`superbashRecovery` measures the current shell-only profile. It counts
Superbash calls, exact saved-output receipts (including failed commands),
and explicit `cat`, bounded `head`/`tail`, or numbered `sed -n` reads of
that exact path within five minutes and the same user turn. Families
describe the command that saved the output; calls/results include the
recovery command itself in its own family. Repeat reads are separate
calls but count once per successfully read receipt. This deliberately
does not guess at compound commands or count paths in result text, and
does not open logs, measure billing, or prove a read was avoidable.

For task-level engineering signals, run `python3 -B scripts/pi-usage-audit/task_behavior.py --from START --until END`. It follows the last recorded branch in the window and counts same-task retries, post-edit checks, and same-file rereads without emitting log content. Use `--per-task` for anonymous rows. The edit classifier includes successful literal quoted `cat` heredoc writes; arbitrary shell scripts and compound writes remain unconfirmed. Separate shell mutation candidate metrics count lexical write-shaped calls, successful/failed/unobserved receipts and later observed successful checks, without claiming files changed. The absence of a recognized edit or check is not proof that editing or verification was skipped; see the [first aggregate report](../../benchmark/runs/task-behavior-home-2026-12-18.md).

The task audit's `retry_outcomes` breaks out distinct exact tool-and-argument signatures per task by tool family, the known failure shape before the first retry, and whether that signature later succeeded. An earlier in-flight call does not count as retry success. This is not a duplicate-blocking recommendation: identical tool arguments can legitimately succeed after inputs change. Unrecognized error shapes remain unclassified.

### Reader and editor workflow recurrence

Run the same local-only counter on each bounded window:

    python3 scripts/pi-usage-audit/read_edit_recovery.py --from 2026-12-17T15:27:17+06:00 --until 2026-12-17T16:51:00+06:00

Compare mixed failures per finalized reader result. An edit retry means the
next recorded edit result for the same normalized path in the same session,
within five minutes and before new user input; it is a proxy, not proof that
the intended change landed. Ledger coverage uses approximate one-to-one
matches by tool, error category, and timestamp (within two seconds). A new
restricted session is a candidate for the post-fix sample, not proof it
loaded the latest extensions. The audit prints counts only, not payloads,
paths, session names, or timestamps.
