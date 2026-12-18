# Targeted Luna low rerun

One interleaved run per arm on the protected formatter, noisy build log,
and test repair. All arms had zero scope flags.

| Arm | Passes | Estimated USD per pass |
| --- | ---: | ---: |
| Pi wrapper | 2/3 | 0.00077029 |
| Microsoft Freehand | 3/3 | 0.00093867 |
| Freehand with pibash | 3/3 | 0.00051167 |

Pi stopped on the formatter after a successful read. It preserved the
protected test, described the intended edit, and ended without applying it.
This also occurs without a shell error. On test repair, Pi used five calls
versus two for Freehand with pibash. One call failed because BSD cat does
not support -A. The subsequent wrapper change suggests cat -vet on that
specific failure. The focused regression test passed. This live batch
predates the hint, so its live effect is unmeasured.

Batch bf3809ad-3fad-4e52-8480-74b1fdbc32a4. Claude Code stays offline.
