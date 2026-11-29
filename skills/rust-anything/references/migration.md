# Port code to Rust without changing behavior

1. **Profile first.** Measure the real caller, including boundary overhead. Rank units by end-to-end cost and portability. For a whole application, map dependencies, I/O, and public entry points; identify what should stay in the source language. Agree on the first unit and whether Rust will replace it, keep permanent bindings, or use temporary bindings for the transition.
2. **Record behavior before porting.** Use the existing tests and representative inputs to capture outputs, error types, ordering, and side effects. Add boundary cases, including malformed input and Unicode where applicable. Treat the original as the oracle, even for known bugs; fix those in a separate change after parity. Keep sensitive inputs out of recordings.
3. **Port one unit.** Preserve the caller-facing contract. Reuse libraries and keep generated bindings separate from hand-written logic. If a hot loop crosses the language boundary once per item, benchmark batching the loop in one call rather than assuming faster Rust code lowers end-to-end latency.
4. **Verify before switching.** Diff the recorded cases against the port; explain any approved difference. Run scoped formatting, Clippy, and tests. Benchmark optimized builds through the real call path and compare latency and memory over repeated runs. A passing diff does not establish a speedup.
5. **Cut over with approval and rollback.** Start with replay, or shadow computations without duplicating externally visible writes. Keep serving the original result until parity and the benchmark gate pass. Switch one unit at a time and retain a way to revert. Remove the original only after the agreed cutover checks pass.

## Optional tooling

The [rust-anything CLI](https://github.com/erkamyaman/rust-anything) can plan a
migration, record and replay cases, build a bridge, check parity, and gate a
cutover. Use the installed CLI directly in Pi; no MCP or agent setup is required.
Check `rust-anything --help` and the relevant subcommand's `--help` for your
version. Do not run a command that rewrites callers or enables a port without
approval. The workflow above works with existing project tests and benchmarks
if the CLI is not available.
