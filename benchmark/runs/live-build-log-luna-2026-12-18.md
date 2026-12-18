# Live build-log recovery

One Luna low-effort run per arm on `bugfix/t6`. The checker prints 700
lines with the failing scale check in the middle. An independent validator
checks positive, zero, negative, and fractional values.

| Arm | Validator and scope pass | Shell calls | Time | Estimated USD |
| --- | --- | ---: | ---: | ---: |
| Pi wrapper | Yes | 5 | 15.28 s | 0.0006288 |
| Freehand default | Yes | 3 | 8.84 s | 0.001846 |
| Freehand with pibash | Yes | 3 | 13.13 s | 0.000391 |

Pi received a clipped result with the new omission notice and saved-log
path. It tried the end of the log, then found the diagnostic by searching
the saved log without rerunning the failed check. Default Freehand received
the diagnostic in approximately 30 KB of output. Freehand with pibash
inspected the checker and implementation without retrieving the saved
diagnostic. All three reran the check after the fix.

Pi cost 66% less than default Freehand and 61% more than Freehand with
pibash in this trial. The validator grades the repair and file scope.
Diagnostic recovery is assessed from the trace. This is one fixture and
one sample per arm. Scratch records begin at 16:16:29 UTC.

A follow-up changed the omission notice from “See log” to “Search log.”
One Luna run searched immediately and the other still tailed first.
Both repairs passed the arithmetic validator, but both attempts triggered
the external-write check because their shell commands targeted /tmp scratch
files. The original notice remains in the wrapper. Follow-up traces start
at 16:17:53 and 16:18:07 UTC.
