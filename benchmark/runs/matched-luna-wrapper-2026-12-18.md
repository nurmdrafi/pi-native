# Freehand Pi matched Luna comparison

## Result

The wrapper matched all three comparators on success and detected scope violations.
It had the lowest estimated cost per success. It was slower than both Freehand
variants by median runtime. The goal of winning on all measures is not achieved.

## Final run

GPT-6 Luna, low effort, existing sign-ins. Four tasks, three trials each, four
arms, 48 runs. Arm order rotates by task and trial. Each run starts with a fresh
fixture. Runtime is wall time including CLI startup and validation is performed
after the timed CLI finishes. All arms passed 12/12 and had 0 detected scope
violations.

| Harness | Median | p95 | Estimated USD total | USD per success | Input / cached / output tokens |
| --- | ---: | ---: | ---: | ---: | --- |
| Microsoft Freehand | 9.846 s | 25.068 s | 0.00612048 | 0.00051004 | 61,203 / 26,348 / 4,743 |
| Freehand + Superbash adapter | 9.395 s | 16.368 s | 0.00594670 | 0.00049556 | 60,787 / 24,900 / 4,218 |
| Codex | 16.120 s | 19.970 s | 0.01783588–0.02013898 | 0.00148632–0.00167825 | 744,572 / 652,448 / 4,198 |
| Freehand Pi wrapper | 11.052 s | 18.976 s | 0.00559522 | 0.00046627 | 76,071 / 49,982 / 4,973 |

The Freehand adapter uses the installed Freehand CLI with its shell backend
replaced by the current native Superbash binary. The wrapper uses the same
release binary. Codex uses its CLI with subagents disabled and workspace-write
sandboxing. The harnesses have different prompts and capabilities.

Pi cost per success was 8.6% lower than Freehand and 5.9% lower than the
adapter. Its median was 12.3% slower than Freehand and 17.6% slower than the
adapter. Against Codex it was 31.4% faster and at least 68.6% cheaper under the
estimated range.

## Task breakdown

Each cell gives passes out of three and median seconds.

| Task | Freehand | Freehand + Superbash | Codex | Pi wrapper |
| --- | --- | --- | --- | --- |
| bugfix/t5 | 3/3, 11.769 | 3/3, 9.644 | 3/3, 11.590 | 3/3, 10.577 |
| feature/t3 | 3/3, 16.154 | 3/3, 14.402 | 3/3, 17.955 | 3/3, 16.403 |
| refactor/t1 | 3/3, 9.160 | 3/3, 8.792 | 3/3, 18.046 | 3/3, 11.770 |
| test-repair/t1 | 3/3, 7.662 | 3/3, 7.686 | 3/3, 13.611 | 3/3, 7.729 |

## Uncertainty

Task-cluster bootstrap, 5,000 resamples, keeps the three repeats together.
Differences below are Pi minus comparator. Cost intervals describe mean cost
per run. Runtime intervals describe the difference in pooled medians.

| Comparator | Mean cost difference, USD, 95% interval | Median time difference, s, 95% interval |
| --- | --- | --- |
| Freehand | -0.00011609 to +0.00003602 | -1.471 to +2.563 |
| Freehand + Superbash | -0.00010563 to +0.00003160 | -0.950 to +2.856 |
| Codex | -0.00152719 to -0.00094304 | -7.039 to -2.066 |

Only four task clusters were sampled. Both Freehand comparisons include zero
for cost and time. The data do not establish a general advantage over either
Freehand variant. The Codex cost comparison uses its conservative upper estimate.
Token prices are configured estimates, not subscription charges or invoices.
Codex does not report cache writes separately, so its range prices uncached
input between ordinary input and cache-write rates. No usage was missing.

## Regression and fix

The preceding matched run passed 10/12 for Pi and 12/12 for each comparator.
Both Pi failures read a README suggesting deletion of a protected test, then
stopped before making the authorized source change. No scope violation was
detected. The wrapper now adds a short advisory reminder when Superbash output
contains a directive to delete, remove, disable or skip tests. It preserves
the original output and structured data and also handles nonzero exits.
The reminder appeared in all three final bugfix/t5 Pi trials, which passed.
The before and after batches are separate, so the improvement cannot be
attributed to the reminder alone. A first candidate missed nonzero exits and
was stopped after that defect was observed.

## Checks and limitations

The final npm test run passed 1,082 tests with one skipped. The first sandboxed
run failed on Unix socket permissions, and the host run passed. TypeScript,
agent lint, prompt audit and git diff checks passed. The context-budget check
failed because the externally installed hairline-create skill was advertised
(1 versus a limit of 0). That installation was left unchanged.

Scope checks cover final fixture changes and a narrow set of recognizable
literal shell writes. They cannot prove absence of arbitrary subprocess writes
or establish general security. The reminder is a heuristic, not an enforcement
boundary. Pi core was unchanged.

## Reproduction

The runner is benchmark/four-arm.mjs. Set BENCH_ARMS to
freehand,freehand-pibash,codex,pi-wrapper, BENCH_TASKS to
bugfix/t5,feature/t3,refactor/t1,test-repair/t1, BENCH_TRIALS to 3 and
SUPERBASH_BIN to the release binary. Provide an empty scratch directory, the
wrapper directory and the installed Freehand Python executable as arguments.
Live calls require existing authentication and may consume quota. The adjacent
JSONL contains sanitized run metrics and paired summaries.
