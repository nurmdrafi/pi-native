# Native worker reuse

Sequential background-enabled calls now reuse one idle native worker. Concurrent
jobs retain exclusive workers. Session shutdown closes the idle worker.

Six alternating local samples of 50 `true` commands took 99.1–106.2 ms with
forced cold workers and 50.5–52.7 ms with reuse. This measures local dispatch
overhead only. It does not measure model cost or end-to-end task latency.

Run `PI_BASH_BIN="$PWD/rust-tools/target/release/pibash" node benchmark/pibash-worker-reuse.mjs`
after building the wrapper binary.

The subsequent live Luna comparison on four tasks passed 4/4 for both Pi and
Freehand pibash with zero scope violations. Pi averaged 15.271 s and estimated
USD 0.00221171 total. Freehand averaged 13.217 s and USD 0.00205700 total.
This comparison does not isolate worker reuse from harness differences.
