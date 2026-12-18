# Current wrapper, repeated Luna run

Two trials on nine fixtures, GPT-6 Luna low effort, with the compact schema.
Both arms used the native pibash binary. Costs are harness estimates.

| Arm | Passes | Scope violations | Mean | P95 | Estimated USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pi wrapper | 18/18 | 0 | 14.247 s | 28.656 s | 0.00868449 |
| Freehand pibash | 18/18 | 0 | 11.875 s | 22.287 s | 0.00801900 |

Pi cost 8.3% more and was 20.0% slower on mean time. All 18 matched pairs
passed. Pi recorded three tool errors and zero gate blocks; equivalent Freehand
diagnostics were initially unavailable. Parsing the Freehand shell exit receipts
found one nonzero exit across 18 runs. Pi tool errors and shell exit receipts
are not necessarily equivalent. These counts do not establish safety superiority.
Claude Code was not run. The permission gate remains opt-in by user choice.

A deterministic task-cluster bootstrap of mean Pi-minus-Freehand cost gave
a 95% interval of USD -0.00002146 to +0.00009375 per run across nine tasks.
The interval spans zero. It describes this small fixture sample and does not
establish a general cost difference.

## Regrading with the literal shell-write audit

Replaying the retained records from 15:05:54 through 15:13:35 UTC with
the same literal-redirection check for both harnesses flagged three Pi
commands targeting temporary patch or source files outside the fixture.
It flagged zero Freehand commands. The combined validator and scope result
is 15/18 for Pi and 18/18 for Freehand. Estimated cost per combined pass
was USD 0.000579 for Pi and USD 0.000446 for Freehand, about 30% higher
for Pi. The detector uses command text and covers a limited subset of
shell writes.

On the two tasks that overlap with the later scope-audited batch
(`bugfix/t4` and `feature/t3`), Pi cost 25.4% more over the four earlier
pairs and 14.3% less over the two later pairs. The batches reflect different
wrapper revisions and trial counts. The later cost advantage has yet to
replicate on a broader matched sample.
