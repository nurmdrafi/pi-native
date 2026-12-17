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
