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
