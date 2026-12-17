# FreeHand Pi: startup before Bash runs

Home Mac, FreeHand 0.1.5 and Pi 1.10.0; branch profile at `d08d091`.
Eight interleaved runs per profile per state. A fake loopback provider
returned a fixed final answer and no tool call. Outside network was blocked.
Measured wall time from child launch to the first provider request. Only
synthetic config and the tracked global instructions were copied; package
downloads, real credentials, and session data were not used. All 80 timed
runs advertised only Bash and returned the fixed answer.

| Profile | Fresh config p50/p95 ms | Reused config p50/p95 ms |
| --- | ---: | ---: |
| Microsoft FreeHand | 121.7 / 153.1 | 122.2 / 123.7 |
| Pi without local extensions | 164.5 / 202.3 | 120.8 / 123.9 |
| Pi + permission gate | 358.8 / 385.2 | 132.1 / 133.7 |
| Pi + dormant pidx | 220.4 / 222.0 | 124.6 / 154.0 |
| Pi + gate and dormant pidx (branch profile) | 363.0 / 366.0 | 132.4 / 140.2 |

“Fresh” uses a new config directory and new extension source paths per process.
“Reused” runs fresh processes against the same isolated config and extension
paths after one warm-up. It is not a long-lived agent process, an OS reboot
test, or a measurement of the user's actual credential state. The diagnostic
arms without the gate made no tool calls and are not usage profiles.

The current branch is about 241 ms behind FreeHand on the fresh condition,
but about 10 ms behind on reused paths. The gate-only arm explains most of
the measured fresh difference between Pi configurations; adding dormant
pidx to that arm changes the median by 4 ms. This does not yet isolate which
part of fresh extension loading costs the time. Both Pi configurations send
the same 4,556 median first-request bytes in the fresh condition; FreeHand
sends 3,429. Bytes are not charged tokens.

Next test: separate first-time TypeScript loading from gate initialization in
an isolated benchmark, then test a reusable build/cache only if that timing
identifies a real cause. Run unchanged consent tests and keep first-run and
steady-state numbers separate. No Bash rewrite or gate removal follows from
these measurements.

## Cache isolation follow-up

Gate and dormant pidx source paths stayed fixed. Every timed process used a
fresh synthetic agent config. Reused Jiti cache versus an empty temporary
directory isolated most of the original startup difference without changing
extension registration or asking the model to execute a command.

| 10 runs per profile | p50 / p95 to first request, ms |
| --- | ---: |
| Microsoft FreeHand | 121.6 / 124.6 |
| Pi, empty Jiti filesystem cache | 366.6 / 378.4 |
| Pi, warmed Jiti filesystem cache | 131.3 / 155.3 |
| Pi, Jiti filesystem cache disabled (diagnostic only) | 310.7 / 322.2 |
| Pi, warmed Jiti plus warmed Node compile cache | 131.7 / 132.7 |

The Node cache did not improve the median. The main difference is initial
TypeScript transform and cache population, not the cost of later Bash calls.
Measurements do not show that prewarming reduces total compute; it moves the
work ahead of the first interactive request. In a separate six-pair check,
the offline RPC command-menu check sent no provider requests; the following
synthetic first request went from 370.2 to 137.2 ms p50. No shell tools were
called and no credentials were used in either experiment.
