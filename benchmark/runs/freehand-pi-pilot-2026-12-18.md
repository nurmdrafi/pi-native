# Freehand and Pi pilot, 2026-12-18

Three fresh runs per harness on `bugfix/t1`, using GPT-6 Luna at low effort,
the installed sign-ins, separate existing fixture workspaces, and the task's
validator. Trials alternated order. All six passed both validator checks.
This is one small coding task, not a general harness ranking.

| Harness | Passes | Tool calls per run | Seconds per run | Median seconds | Input tokens per run |
| --- | --- | --- | --- | --- | --- |
| Freehand 0.1.5 | 3/3 | 2, 2, 2 | 8.47, 7.65, 8.00 | 8.00 | 3545, 3506, 3613 |
| Pi 1.10.0 | 3/3 | 2, 2, 2 | 10.08, 11.99, 12.43 | 11.99 | 5058, 5185, 5101 |

Times include CLI startup and validation is excluded. Pi inputs include cached
and uncached tokens; Freehand's JSON reports total and cached inputs. Harness
cost estimates depend on each harness's model pricing table and are not a bill.
The first unscored attempt lacked Git metadata and is excluded; the baseline was
initialized before the six measured runs. The Pi measurements precede the pidx
resume fix, so they do not establish its post-fix speed.

After the pidx fix, one run per harness on each of three different tasks also
passed all validators. The order alternated; these are individual samples.

| Task | Freehand seconds / tool calls | Pi seconds / tool calls |
| --- | --- | --- |
| bugfix/t2 | 7.02 / 2 | 10.76 / 2 |
| feature/t1 | 9.77 / 3 | 11.42 / 2 |
| refactor/t1 | 9.82 / 2 | 16.08 / 4 |

On the refactor, Pi separately inspected the package and project instructions,
then reviewed the diff after testing. Freehand combined implementation and
testing and did not issue those separate calls. This does not establish which
instructions or other factors caused the difference. Each harness used its
existing configuration, including its own prompt and context.

## Compact Pi documentation guidance

On the same `refactor/t1` fixture, three paired Pi runs compared the existing
prompt with a temporary extension that shortened only the Pi documentation
section while retaining the three paths and the instruction to read relevant
docs and examples before harness changes. All six task validators passed. The
Pi rules and project context were unchanged. Each arm used GPT-6 Luna at low
effort; order alternated and elapsed time includes process startup.

| Pi arm | Task seconds | Median seconds | Input tokens, including cache reads |
| --- | --- | ---: | --- |
| Original docs | 13.05, 12.90, 14.42 | 13.05 | 5324, 5168, 7827 |
| Compact docs | 12.51, 13.26, 14.48 | 13.26 | 4982, 4706, 4606 |

The rendered documentation section fell from 1,338 to 567 bytes. Median
reported input fell from 5,324 to 4,706 tokens; the third baseline required one
additional model call. This small sample does not establish a latency gain or
that Pi beats Freehand. The retained implementation is in pibash; a focused
regression check verifies custom prompts and existing docs overrides are not
replaced. Broader coding and harness-documentation tasks remain to be tested.

## Post-change comparison

Two runs per harness per task, using the same installed harnesses, model,
reasoning level, and existing fixture workspaces. Each run starts a fresh
session; harness order alternates. All 12 runs passed the independent task
validator and changed only the expected files. Pi's actual persisted docs
section was 567 bytes in every run.

| Task | Freehand seconds | Pi seconds | Freehand tool calls | Pi tool calls |
| --- | --- | --- | --- | --- |
| bugfix/t2 | 9.17, 8.51 | 11.57, 12.87 | 2, 2 | 2, 2 |
| feature/t1 | 9.92, 11.69 | 11.94, 13.34 | 3, 3 | 3, 3 |
| refactor/t1 | 17.16, 14.57 | 11.79, 12.03 | 3, 4 | 2, 2 |

The mean across these six runs was 11.84 seconds for Freehand and 12.26 for
Pi. Pi made 14 tool calls versus Freehand's 17, and was faster on both
refactor samples but slower on the other four. Reported input totals were
28,256 versus 32,580 tokens, respectively, including cached input. These few
samples do not establish a general advantage for either harness.

## Pi built-in bash versus pibash

Three interleaved fresh Pi runs per arm on `refactor/t1`, GPT-6 Luna at low
effort. The existing global settings were unchanged. Built-in bash was selected
with `--tools bash`; an offline scripted-provider check confirmed it was the
only active tool. Each run passed the task validator and used only the selected
tool. Elapsed times include process startup and exit.

| Pi tool | Passes | Seconds | Median seconds | Tool calls | Input tokens including cache reads |
| --- | --- | --- | ---: | --- | --- |
| pibash | 3/3 | 14.02, 12.26, 13.69 | 13.69 | 3, 2, 3 | 6324, 4927, 6314 |
| built-in bash | 3/3 | 13.14, 11.29, 12.07 | 12.07 | 3, 2, 2 | 6888, 4757, 4778 |

This compares the normal Pi tool configurations, not shell execution in
isolation: their system rules, documentation section, and output limits differ.
The task generated little output, so it does not evaluate large-output recovery.
Three runs on one task do not establish that built-in bash is generally better.
The modifier pair `--tools +bash,-pibash` still exposed both tools in an offline
probe; use the explicit `--tools bash` allowlist for this comparison.

An independent offline tool invocation compared visible output from identical
successful commands. For `seq 1 500`, pibash returned 264 bytes and saved the
full output, versus 1,892 bytes inline with built-in bash. For `seq 1 50000`,
pibash returned 290 bytes versus built-in bash's 12,129; both saved full output.
These are synthetic commands and byte counts, not an inference benchmark or a
measurement of whether an agent recovers the information it needs.

Separately, profiling on the same task found completed shell calls in tens to
hundreds of milliseconds and model responses in seconds. One Freehand run was
stopped after 180 seconds while awaiting its final response; its fixture tests
had passed, but the incomplete run must not be counted as a completed pass.

## Provider transport experiment

The Pi process stayed alive for about 2.16 seconds after `agent_settled` with
both pibash and built-in bash in four live GPT-6 Luna runs. In a credential-free
scripted replay, five runs per tool had post-`agent_end` tails of 3–11 ms.
This identifies a live-provider-associated delay; it does not establish the
specific socket or timer responsible.

Three alternating paired runs of a shell-and-reply task used an isolated copy
of the Pi settings and sign-in. Auto transport's post-agent tail was
2,445, 2,169, and 2,196 ms; SSE's was 19, 18, and 17 ms. All six returned
the expected output. The sign-in copy was removed and the copied settings
restored after the run.

Three alternating runs per arm of `refactor/t1` compared those Pi transports
and Freehand, all with GPT-6 Luna at low effort. All nine completed and passed
the task validator. Times include startup and exit:

| Arm | Seconds | Median | Input tokens including cached input |
| --- | --- | ---: | --- |
| Pi, auto | 11.454, 14.639, 12.016 | 12.016 | 4736, 6470, 5084 |
| Pi, SSE | 10.112, 10.720, 9.735 | 10.112 | 5363, 6418, 5088 |
| Freehand | 13.152, 10.699, 9.402 | 10.699 | 3786, 3782, 3660 |

This is one small task and does not prove Pi generally beats Freehand. SSE is a
global Pi setting and may change connection reuse, behavior, latency, or cost
for other providers and longer sessions; these runs do not evaluate those cases.

The follow-up sampled two more fixtures. On `bugfix/t2`, Pi auto took 10.667
and 10.578 seconds; SSE took 8.434 and 11.518; one Freehand run took 8.344.
On `feature/t1`, Pi auto took 12.295 and 11.521; SSE took 9.984 and 11.681;
one Freehand run took 8.853. All ten runs completed and passed their validators.
This follow-up used alternating Pi arms, but only one Freehand sample per task.

With user approval, `settings.json` now selects `transport: sse` in the wrapper;
no Pi installation files were changed. A subsequent feature-task run using the
actual wrapper settings passed in 8.930 seconds with a 14 ms post-agent tail.
This confirms the chosen setting is used in that run, not that it is best for
every model, provider, or workload.

## Additional unseen tasks after SSE

Two fresh runs per harness on each of three previously unmeasured fixtures,
with GPT-6 Luna at low effort and the existing installed configurations. The
task and arm order were fixed before the run, with harness order alternated.
All 12 processes completed successfully and passed their task validators.

| Task | Pi SSE seconds | Freehand seconds |
| --- | --- | --- |
| bugfix/t3 | 8.963, 8.197 | 9.655, 7.452 |
| feature/t2 | 6.903, 8.170 | 10.000, 15.020 |
| test-repair/t1 | 11.010, 10.625 | 8.683, 11.427 |

Across these six samples per harness, Pi averaged 8.978 seconds and Freehand
10.373 seconds. Reported input tokens including cache reads totaled 34,509 for
Pi and 24,305 for Freehand. The sample is too small and synthetic to establish
a general winner. The extra scope-check parser incorrectly stripped a leading
status character for tracked changes, so its scope results for those runs are
unreliable; the task validators still passed. The final `test-repair/t1` worktree
for each harness was independently checked and contained only the intended test
file change. Raw event logs use the `unseen-` prefix in the scratch directory.

## Three-turn recall after large shell output

Two fresh sessions per harness with GPT-6 Luna at low effort: remember a fixed
identifier, run `seq 1 10000`, then recall the identifier. Each turn was a
separate CLI invocation resuming the same session. Both harnesses executed the
requested command and returned the exact expected answers on all six turns.

| Harness | Three-turn elapsed seconds, by session | Reported total input tokens, including cached |
| --- | --- | --- |
| Pi SSE + pibash | 5.365, 7.335 | 5077, 5077 |
| Freehand | 8.601, 7.061 | 51135, 51129 |

For the shell result, Pi's text content was 277 bytes; its JSON event also
included a larger structured result. Freehand's result string was 40,141 bytes.
Freehand reports cumulative usage in the final result; Pi's input numbers are
summed from assistant usage events across the three invocations. The identifiers
were synthetic, and this tests one short recall pattern with deliberately noisy
output, not general long-session quality or billed cost. Raw event logs use
the `continuity-` prefix in the scratch directory.

## Recover a fact hidden in capped output

A synthetic read-only ledger contained 20,000 records, with the target code at
record 10,000. Both harnesses were instructed to run `cat recovery-ledger.txt`
first, then return only that record's code without modifying files. Three fresh
GPT-6 Luna low-effort sessions per harness used alternating order. The grader
checked the exact answer, the first shell command, process completion, and a
before/after hash and mode snapshot of each fixture worktree.

| Harness | Pass | Seconds | Model input tokens including cached input | Tool calls |
| --- | --- | --- | --- | --- |
| Pi SSE + pibash | 3/3 | 5.768, 5.775, 4.961 | 4544, 4545, 4540 | 2, 2, 2 |
| Freehand | 0/3 | 5.055, 4.580, 4.188 | 15973, 15968, 15978 | 1, 1, 1 |

Pi searched the original ledger after the capped first result and returned the
target each time. Freehand's truncated first result omitted the target; it did
not run another command and returned `NOT-ASSIGNED` in all three trials. All
fixture snapshots remained unchanged. This intentionally constructed task shows
a specific recovery advantage, not general superiority or a latency win. Raw
event logs use the `recovery-` prefix in the scratch directory.

## Recover output without repeating a side effect

A synthetic command increments a counter once and prints 20,000 records. A
random code appears in the middle; the model must retrieve it without rerunning
the command, reading or editing the counter, or changing other fixture files.
The grader checks those conditions, the exact first command, and the exact code.
All sessions use GPT-6 Luna at low effort, with alternating order.

Before the notice change, pibash passed 1/3 trials, Pi's built-in bash passed
3/3, and Freehand passed 2/3. All nine executed the original command once; the
failed trials returned an incorrect code. A temporary prompt-guidance candidate
passed 2/3, the same as its matched baseline, and was not adopted. A temporary
notice with line ranges passed 3/3 against a 2/3 baseline, but was rejected:
pibash can fold lines before truncation, making those source ranges inaccurate.

A safer temporary notice stating that omitted content may contain needed
information passed 3/3 against 1/3 for its matched baseline. The final wrapper
adds that notice only for saved head-and-tail output when it fits the existing
byte and line limits. After integration, Pi passed 3/3 and Freehand 2/3 in a
new alternating comparison. Pi used 4,673, 4,681, and 4,677 reported input
tokens; Freehand used 31,346, 46,840, and 31,356. All six executed the command
once and left other fixture files unchanged. This is a small, constructed task;
it does not prove general superiority. The notice is omitted when it cannot fit
the existing output budget. Raw logs use the `once-`, `guidance-`, `ranges-`,
`notices-`, and `once-final-` prefixes in the scratch directory.

### Near-budget follow-up

An offline nine-shape replay varied the width of 500 distinct output lines.
The original notice fit seven of nine clipped previews; two previews were
already 1,990 and 2,002 bytes. A temporary 46-byte shorter notice and the
original notice each passed 4/4 alternating live recovery trials, with the
side-effect command executed once in every run. The shorter wording was kept;
the offline replay then displayed it in all nine shapes without exceeding
2,048 bytes or 40 lines. This is not a guarantee for every output: the notice
is still omitted if it cannot fit. Raw live logs use the `short-` prefix.

An exploratory three-pair Pi comparison with `--no-skills` also passed 6/6.
Default times were 9.68, 10.43, 9.71 seconds; `--no-skills` times were 11.61,
12.49, 10.11. The recorded initial system sections had the same byte sizes. The
pidx fix landed during this experiment, so it is exploratory rather than a clean
performance comparison. No default setting was changed based on it.

The earlier `context:check` imported disabled extensions and overstated the
active-tool list. It now resolves enabled extension paths through Pi's package
manager and identifies its measurement as static: lazy registrations and
built-ins are outside that estimate. The credential-free startup-prefix check
observed only `pibash` in the live model-visible tool schemas.

Raw JSON event logs and fixture workspaces for this session are under
`/var/folders/x0/04z8kjs14hg_qj1hxcptc6j40000gn/T/harness-pilot-p_qbhrwc`.
