# Task-level Pi behavior audit

Home Mac, December 18, 2026. Local session metadata for the fixed UTC window December 4 18:00 to December 18 18:00 (end exclusive); includes transferred files already in the default session directory. No model calls or raw log disclosure. Run `python3 -B scripts/pi-usage-audit/task_behavior.py --from START --until END`; `--per-task` emits anonymous signal rows without paths, arguments, prompts, or source output.

A task here is a user-started turn with assistant activity, not a complete project or inferred user intent. The audit follows the last recorded message’s ancestry within the window, ignores parallel verification in the same call batch as the last edit, and treats a normal model stop as a completed turn, not as task success. The check classifier recognizes common test, typecheck, lint, build, and Git whitespace commands, including simple successful `&&` chains. Unrecognized commands, manual verification, browser checks, omitted logs, and checks in different tasks are not counted.

| Signal | Count |
| --- | ---: |
| Session files / user-started tasks | 67 / 401 |
| Tasks with tool calls / completed turns | 322 / 340 |
| Completed turns with a successful edit or write | 111 |
| Later recognized successful check | 21 |
| Later recognized checks failed, with no observed pass | 1 |
| No recognized check after the last edit | 89 |
| Recognized checks only before the last edit (subset of 89) | 7 |
| Same-file reread after a successful edit | 15 |
| Reread with a later same-file edit / without one | 10 / 5 |
| Exact retry after error / repeated already-failed command or arguments | 9 / 1 |
| Tasks with a recorded provider error or abort | 18 |

The most actionable signal is the seven stale verification sequences: evidence from before the final edit does not verify the final state. Inspect how those cases finish before adding a global rule, since some checks may legitimately cover unchanged scope. The one task with only a failed recognized check is worth auditing separately; a normal stop does not prove that the response claimed success. The 89 without a recognized later check are a coverage signal, not 89 proven bugs.

Do not broadly suppress same-file rereads. Two-thirds of observed rereads were followed by another edit to that file; that is not proof that the reread caused a correction, but it does rule out treating all 15 as obvious waste. Next compare late-check behavior with fixtures that have explicit acceptance criteria, and measure representative high-risk and simple changes separately.

## Follow-up: final-status and recovery signals

Same 67 files and 401 tasks, same fixed window. The audit classifies only the final edit batch's recorded filename suffix and a bounded set of phrases in the last assistant response. Quoted or fenced material is ignored; opt-out phrases and obvious conditionals are treated conservatively. It emits only fixed counts, not the text, paths, or exact commands.

| Signal | Count |
| --- | ---: |
| Checks only before the last edit, final batch includes a recognized code file | 4 of 7 |
| Checks only before the last edit, final batch is docs-only by extension | 3 of 7 |
| Stale-check code tasks with unqualified pass language | 2 of 4 |
| Task with failed later checks only and pass language | 1 |
| Tasks with a tool error | 157 of 322 tool-using tasks |
| Tasks with an exact retry that later succeeded | 4 of 9 exact-retry tasks |
| Tasks with a failed edit and later successful edit to the same path | 17 |
| Tasks with recorded provider error/abort and a subsequent normal stop | 2 of 18 |

The two stale code cases and the failed-check pass-language case are the strongest follow-up candidates. Pass language may refer to a different check, an earlier revision, or evidence missing from these logs: these counts are not confirmed false reports. Likewise, a later successful edit is an observed recovery signal, not proof of correctness. Some identical retries recovered, so do not block all of them. Keep the next improvement focused on whether the final reply distinguishes the checks that passed **after** the last relevant edit from older, unrun, or failed checks.

## Successful check reruns

Of 52 recognized successful checks in the same fixed sample, 10 had a conservative comparison shape: one known check, optionally preceded by a literal directory change. **Zero** were repeated with the same tool arguments in a later batch of the same task without an intervening possible mutation. Different working directories, changed arguments, same-batch calls, unknown commands, compound commands beyond the directory change, and explicit failed results do not qualify as reusable evidence. This does not establish identical inputs or prove the other checks were necessary; it limits where an optimization might be safe to test. Do not add a check cache or spend live tokens benchmarking it on this evidence.

## Follow-up: which exact retries recovered?

The same 401-task window had 11 distinct retried tool-and-argument
signatures across nine tasks. Four of nine shell signatures later worked
with identical arguments; five did not have a later identical success.
Both reader retries followed invalid `hits` arguments and showed no
later identical success. This does not count recovery with different
arguments or prove that a task failed.

Do not suppress all retries. Surface a valid next call in the reader's
invalid-hits error instead. No change to the default prompt, result
handling, or retry policy is needed. No live model retest was run.
