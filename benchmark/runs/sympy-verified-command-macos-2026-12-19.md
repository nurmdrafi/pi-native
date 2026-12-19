# Freehand Pi SymPy trial with a verified test command

One GPT-6-Luna low trajectory through Freehand Pi 1.10.0 on macOS, with the same pinned SymPy base, model, and independent grader as the prior failed repair. The prompt added the verified public test command and requested the same issue reproduction before and after the edit. The preflight gave 26 public passes and one expected failure; the unchanged independent baseline gave 37 passes and two failures. A setup launch with a misnamed sandbox file stopped before Pi started (empty event stream); it did not use the model.

| Measure | Prior attempt | Verified-command attempt |
| --- | ---: | ---: |
| Independent grader | 37 passed, 2 failed | 37 passed, 2 failed |
| Input tokens | 128,902 | 54,229 |
| Cached input | 118,248 | 46,876 |
| Uncached input | 10,654 | 7,353 |
| Output tokens | 1,695 | 1,446 |
| Wall time before grading | 63.293 s | 57.593 s |
| Assistant turns / tool calls | 20 / 19 | 12 / 11 |
| Estimated cost, not billed | $0.00309538 | $0.00192706 |

The patch made its narrow trigsimp reproduction pass by skipping transformations on non-integer powers of trigonometric expressions. It also introduced a public trigsimp regression (25 passed, one failed, one expected failure), which Pi surfaced using the supplied command. The independent Factors and Fu failures both remained. The grader rejected the patch despite CLI exit zero. No candidate code was accepted.

This trial made the local regression visible and used fewer tokens on the same task, but two failed single trials provide no evidence of better end-to-end repair performance. There is no evidence here to justify a default harness change or another SymPy rerun.
