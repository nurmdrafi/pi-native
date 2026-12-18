# Session-report guidance

An interleaved Luna low pilot on `test-repair/t1` and `feature/t3` compared
the wrapper with an always-visible pidx hint, the wrapper without it, and
Freehand pibash. Results were 2/2, 1/2 and 2/2 respectively. Estimated cost
per success was USD 0.000708, 0.001101 and 0.000503. The no-hint failure
was a literal external-write scope flag. Neither task required pidx.

Batch `c3187636-3328-4190-82e0-dee194536494` does not establish that the hint
caused the difference. The wrapper now includes the short report hint only
for session-history requests. It leaves the full pidx schema inactive unless
explicitly enabled. Focused tests cover conditional guidance, native report
execution on an empty synthetic directory, and tool activation. The live
pilot predates the conditional change.
