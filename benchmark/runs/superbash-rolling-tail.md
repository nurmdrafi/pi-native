# Superbash rolling-tail comparison

Fast Anything 3.1.0 measured the full command in an isolated workspace.
The streaming accumulator now keeps absolute line offsets and defers moving
the tail buffer until compaction. The original baseline was dev at `25d22fc`.

The [nine-trial receipt](superbash-rolling-tail-ab.json) records binary hashes
and individual timings on macOS. The fixture contains 900,000 distinct lines
and 36,000,000 bytes.

| Median | Baseline | Candidate | Change |
| --- | ---: | ---: | ---: |
| CPU | 82.643 ms | 69.588 ms | 15.8% lower |
| Wall | 85.160 ms | 75.765 ms | 11.0% lower |

Both builds returned the same normalized preview and byte-identical recovery
files. The Rust suite passed 172 tests with one ignored, including a new
Unicode compaction test. Node and TypeScript diagnostic preview checks passed.
Ten quiet and active command trials showed similar CPU medians. Sampled peak
RSS varied substantially in the large-log runs, so no memory gain is claimed.
These results cover synthetic local logs and do not establish a general
end-to-end speedup.

Build baseline and candidate in separate directories, then run
`python3 -B benchmark/superbash-rolling-tail-ab.py BASELINE CANDIDATE`.
The script checks full recovery before timing and alternates execution order.
