# Current wrapper cost and behavior, 2026-12-18

Three matched tasks, one run per arm, GPT-6 Luna at low effort. Each run
passed its validator and file-scope check. The Freehand pibash arm uses the
benchmark adapter with the same native binary as the Pi wrapper.

| Arm | Passes | Mean time | Input tokens | Cached input | Estimated USD | Tool calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Pi wrapper | 3/3 | 9.76 s | 16,853 | 10,117 | 0.001224 | 7 |
| Freehand pibash | 3/3 | 9.30 s | 10,917 | 3,587 | 0.001172 | 6 |
| Freehand Bash | 3/3 | 9.98 s | 11,992 | 3,657 | 0.001272 | 7 |

Costs are harness estimates, not billed amounts. Cache accounting and model
context differ. The wrapper was about 4% higher in estimated cost in this sample.

A second batch tested a longer instruction to read named files first. Pi
passed 3/3 at 9.78 s and an estimated USD 0.001222. Freehand pibash passed
3/3 at 9.32 s and an estimated USD 0.001177. The extra instruction was
removed because the sample showed no clear benefit. The shorter tool
description remains, with job controls still documented in the schema and
guidelines.

Focused permission-gate tests passed 34/34. They exercise the gate when
loaded. The current global settings do not explicitly load it, so those tests
do not establish that the gate protects every current session. No live
Claude Code run was performed because its CLI was unavailable on PATH.
See the [scripted Claude comparison](../competitor-scorecard.md) for earlier
local evidence. No general safety or cost advantage is established.

An opt-in gate experiment passed 3/3 with an estimated USD 0.001708 and
15.98 seconds per task, versus 3/3, USD 0.001291 and 10.92 seconds for
ungated Pi in the paired batch. The gate rejected combined shell reads in
all three tasks, causing retries. An experiment with extra startup guidance
passed 2/3 and then 3/3 after clarifying standalone reads, at substantial
latency cost. The extra startup guidance was removed. The gate's rejection
message now specifies the accepted standalone command shape. The gate's
enforcement rules and global settings remain unchanged.

The compact schema removed the inherited environment-inspection hint and
shortened the startup prefix from 4,683 to 4,454 bytes in the offline probe.
The first live batch after this change passed 3/3 on both arms. Four additional
tasks covered two bug fixes, a feature and test repair. Both arms passed all
four validators and file-scope checks.

| Four additional tasks | Passes | Mean time | Input tokens | Cached input | Estimated USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pi wrapper | 4/4 | 9.255 s | 19,483 | 11,855 | 0.00140485 |
| Freehand pibash | 4/4 | 8.514 s | 13,649 | 4,408 | 0.00140600 |

Across these seven tasks both passed 7/7. Pi used 36,651 input tokens and
an estimated USD 0.00267613, versus 24,574 and USD 0.00258300 for Freehand
pibash. Pi was approximately 3.6% higher in estimated cost. One run per task
cannot establish a reliable cost or safety advantage. File-scope checks detect
unexpected fixture changes and do not provide a security sandbox.

Set `BENCH_TASKS` to a comma-separated list of task IDs to select additional
tasks in `four-arm.mjs`. The default remains the original three tasks.

The wrapper now omits the job ID when a command finishes during its initial
wait. Running jobs retain their handles. A fresh three-task paired run passed
3/3 on both arms with no fixture-scope violations. Pi averaged 11.312 s and
USD 0.00131090 total, versus 9.634 s and USD 0.00129000 for Freehand pibash.
This batch did not establish a cost or latency win.

The opt-in gate was retested on `bugfix/t4`, `feature/t1` and `refactor/t1`.
All arms passed 3/3. The gate without the new hint averaged 30.173 s and
USD 0.00208078 total. A benchmark-only hint averaged 14.572 s and
USD 0.00161180. Moving the hint into the pibash tool guidelines produced
17.157 s and USD 0.00158988 in a subsequent run. The contemporaneous ungated
batch averaged 12.382 s and USD 0.00126500. These single runs show substantial
variation. Gate enforcement and global settings remain unchanged.

After trimming the clean, tracked AGENTS.md while preserving its approval
rules, the offline startup prefix fell from 4,468 to about 4,160 bytes.
The following Luna low-effort batch passed all three tasks and scope checks.

| Arm | Mean time | Input tokens | Estimated USD |
| --- | ---: | ---: | ---: |
| Pi wrapper | 10.672 s | 15,158 | 0.00115892 |
| Freehand pibash | 11.275 s | 12,293 | 0.00132500 |

Pi was about 12.5% lower in estimated cost and 5.3% faster in this batch.
Provider cache accounting and run variability limit conclusions from three
tasks. This batch does not compare Claude Code or establish a safety advantage.
