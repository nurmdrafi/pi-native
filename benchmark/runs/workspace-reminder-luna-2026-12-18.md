# Workspace reminder pilot

GPT-6 Luna low effort, one interleaved trial on feature/t1, feature/t3
and test-repair/t1. Earlier runs on these tasks included external scratch
paths. The experimental `pi-wrapper-workspace` arm adds a reminder to keep
scratch files in the workspace and prefer quoted heredocs for patches.

| Arm | Validator and scope passes | Scope flags | Mean time | Estimated USD |
| --- | ---: | ---: | ---: | ---: |
| Current wrapper | 3/3 | 0 | 14.838 s | 0.00167599 |
| Workspace reminder | 3/3 | 0 | 13.543 s | 0.00163178 |

Both arms issued a recognizable test command on every task. The reminder
cost 2.6% less in this pilot. The paired task-level cost interval spans zero.
With zero flags in both arms and three pairs, the reminder remains a
benchmark option. Scratch records span 16:12:50 through 16:14:04 UTC.

## Noisy-log follow-up

Two interleaved trials on `bugfix/t6` passed both the validator and scope
check in each arm. Neither arm had a scope flag. The baseline averaged
12.712 s and USD 0.00047026 per pass. The reminder averaged 15.883 s and
USD 0.00053343 per pass, 13.4% higher estimated cost. This fixture adds
no evidence of a scope benefit. The reminder remains experimental.
Scratch records span 16:19:07 through 16:19:53 UTC and retain the
individual grader checks.
