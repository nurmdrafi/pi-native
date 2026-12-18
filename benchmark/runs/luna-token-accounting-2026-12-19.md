# Luna token accounting

Four tasks (`bugfix/t4`, `bugfix/t6`, `feature/t3`, `refactor/t1`), two
interleaved trials per arm, GPT-6 Luna low. All 24 runs passed validation and
literal scope checks. No usage was missing from the emitted records.

| Arm | Input | Cached reads | Reported writes | Output | API estimate | Per success |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Freehand | 97,878 | 47,061 | 0 | 2,769 | $0.00693681 | $0.00086710 |
| Freehand pibash | 48,120 | 22,220 | 0 | 2,730 | $0.00417720 | $0.00052215 |
| Pi wrapper | 54,156 | 35,231 | 0 | 3,673 | $0.00408131 | $0.00051016 |

Input includes cached reads and writes. Output includes reported reasoning.
Each row sums complete task sessions, including all model/tool follow-ups.
The eight sessions used 33 Freehand model calls, 35 Freehand pibash calls,
and 33 Pi wrapper calls. These are not single-request measurements.
All amounts use the same standard short-context rates per million tokens
of $0.10 input, $0.01 cached read, $0.125 write and $0.50 output. The
30-minute write rate is assumed where lifetime is unavailable. Missing or
inconsistent usage is unknown. Freehand aggregates usage, so totals above
272,000 input tokens are conservatively unpriced. Pi is priced per call.

The wrapper was 41.2% cheaper than Freehand and 2.3% cheaper than Freehand
pibash in this sample. The task-level bootstrap 95% interval for Freehand
pibash minus wrapper cost per run was -$0.00006563 to $0.00008542, spanning
zero. Four tasks are insufficient to establish a general advantage. Shared
provider cache state can influence results. These are API-equivalent estimates
from harness usage, not subscription charges or an invoice.

Rates and accounting guidance are from the [Luna model page](https://developers.openai.com/api/docs/models/gpt-6-luna)
and [prompt caching guide](https://developers.openai.com/api/docs/guides/prompt-caching).
Reprice a four-arm output log with `node benchmark/reprice-luna.mjs OUTPUT_JSONL`.
The run log and per-run events were retained under `/private/tmp/pi-luna-accounted`.
