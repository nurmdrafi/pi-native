# Repeated tool block analyzer

Fast Anything 3.1.0 profiled the deterministic
`node benchmark/repeated-tool-blocks-perf.mjs` workload in a private copy.
The analyzer now indexes candidate offsets by line and preserves source order
for ties. This is an offline analysis utility and does not change live tool output.

Seven timed runs per side measured median baseline 113.32 ms and candidate
36.29 ms, a 3.12× speedup. The reported memory ratio was 1.012. The workload
uses synthetic repeated and unique lines, so these results do not establish
an end-to-end harness speedup.

Fast Anything verified identical workload output. An additional 1,500 seeded
differential cases passed, along with the full Node test suite. Two suite tests
were skipped by the existing test configuration.

To profile, run `fast-anything scan --quick --no-infer -- node benchmark/repeated-tool-blocks-perf.mjs`.
Use `prepare` and `verify` to compare a new candidate in a private copy.
