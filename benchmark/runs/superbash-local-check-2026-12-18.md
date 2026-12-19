# Superbash local check

Darwin arm64, Node v26.15.0. The release binary was built offline from the
current workspace. SHA-256
`64ccf4aca6c7c5fb4f7a03c407d5ed2197fa3c3f24cc2f7d9d4c46bd8b4d98eb`.

The shell latency runner alternated native Pi Bash and Superbash for 20
measured iterations after four warmups. It checked identical text on each run.

| Command | Pi Bash p50 / p95 | Superbash p50 / p95 |
| --- | --- | --- |
| printf hello | 1.01 / 1.09 ms | 1.05 / 1.36 ms |
| printf two lines | 0.94 / 1.00 ms | 1.02 / 1.19 ms |
| scoped rg | 2.55 / 2.84 ms | 2.66 / 2.95 ms |

These are local wall times. The small differences may vary between runs.
No provider calls or billed token measurements were involved.

The offline Rust workspace suite passed 429 tests with one ignored
microbenchmark. That benchmark also passed when run explicitly, averaging
133.283 ms against its 150 ms budget in the debug test build.

Reproduce with `cargo test --offline --locked --workspace` in `rust-tools`,
then set `SUPERBASH_BIN` to the release binary and run
`BENCH_ITERATIONS=20 node benchmark/shell-latency.mjs` from the agent root.

## Installed-binary verification, 2026-12-19

A second 20-iteration local comparison checked output parity for every sample.
It used the installed Home Mac binary, not a fresh release build.

| Command | Pi Bash p50 / p95 | Superbash p50 / p95 |
| --- | --- | --- |
| printf hello | 0.92 / 1.03 ms | 0.99 / 1.09 ms |
| printf two lines | 0.90 / 1.04 ms | 0.96 / 1.09 ms |
| scoped rg | 2.44 / 2.68 ms | 2.50 / 2.59 ms |

The median difference was 0.06–0.07 ms per command. No model calls were made.
