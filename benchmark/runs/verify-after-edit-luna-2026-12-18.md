# Verification reminder pilot

GPT-6 Luna low effort, one matched run each on bugfix/t1, feature/t1 and
refactor/t1. Both arms passed 3/3 with no fixture-scope violations.

| Arm | Mean | Estimated USD | Shell calls containing test commands |
| --- | ---: | ---: | ---: |
| Current wrapper | 13.057 s | 0.00143418 | 3 |
| Verification reminder | 11.684 s | 0.00133229 | 3 |

Both arms issued a recognizable test command on every task. Its lower
estimated cost in three pairs does not establish a repeatable improvement.
The reminder remains benchmark-only. Invocation detection recognizes common
direct commands and can miss tests run through scripts or other shell forms.
Independent grading ran the validators in both arms.
