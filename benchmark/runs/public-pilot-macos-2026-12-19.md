# Public benchmark pilot, 2026-12-19

One attempt per task using Freehand Pi 1.10.0 and GPT-6-Luna low on the Home Mac. No Codex CLI or Harbor. Pi's provider identifier was `openai-codex`; Pi was the agent. Writes were limited to disposable macOS workspaces. This is a two-task diagnostic pilot, not an official leaderboard submission or a speed comparison across suites.

| Task | Outcome | Wall time | Input (cached / uncached) | Output | Model turns / tool calls |
| --- | --- | ---: | ---: | ---: | ---: |
| Terminal-Bench 1 `hello-world` | Pass, 2/2 original verifier assertions | 6.132 s | 2,398 (1,140 / 1,258) | 77 | 2 / 1 |
| SWE-bench Lite `sympy__sympy-18087` | Fail, no patch; baseline reproduced both target failures | 23.790 s | 28,319 (22,649 / 5,670) | 708 | 8 / 7 |

Terminal-Bench's original verifier ran in the upstream Linux image with the native workspace mounted read-only as `/app`. The prompt used the equivalent relative path for the native agent. Wall time is the Pi invocation only, not container setup or grading. The older `hello-world` fixture is a pipeline smoke, not a test of difficult terminal work.

SWE-bench used the dataset's pinned upstream revision (`9da013ad0ddc3cd96fe505f2e47c63e372040916`) and original test patch in a separate verifier checkout. Modern pytest could not collect the historical suite; SymPy's bundled runner gave 37 passes and the two expected failures (`test_Factors`, `test_fu`). Pi reproduced the bug and stopped without changing a tracked source file, so there was no candidate patch to grade. Do not equate a successful CLI exit with a resolved issue.

## Findings to revisit

1. The native task wrapper supplied the SWE-bench problem statement and workspace constraints, but did not explicitly say to implement a patch. Add an explicit completion instruction and fail the evaluation when a requested patch is absent. This is a possible contributor, not a proven cause of the stop.
2. One shell invocation included a nonexistent test directory and returned an error during SWE-bench discovery. Do not infer a general harness defect from one event.
3. Keep Terminal-Bench and SWE-bench results separate. A trivial shell smoke cannot validate the repair path; later select a more representative benign terminal task if a goal requires it.
4. Pin and preflight the historical verifier separately before spending model quota. Retain exact tool receipts and original tests independently of the model's completion message.

No retries, additional model calls, or fixes were made after grading. Raw logs and the official task metadata are retained outside Git in the local benchmark archive; no secrets are committed.

Sources: [Terminal-Bench task](https://github.com/harbor-framework/terminal-bench-1/tree/main/original-tasks/hello-world) and [SWE-bench Lite dataset](https://huggingface.co/datasets/princeton-nlp/SWE-bench_Lite).
