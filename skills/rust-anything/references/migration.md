# Port code to Rust without changing behavior

1. **Choose a verifiable unit.** For a speedup, profile the real workload and rank units by end-to-end cost, including boundary overhead. Prefer deterministic logic with explicit inputs and outputs. Keep I/O and ambient state in the host, or inject dependencies before porting so the effects can be tested. Map dependencies, public entry points, and blocked units for a whole application. Agree on the first unit and whether Rust will replace it, keep permanent bindings, or use temporary bindings.
2. **Capture behavior before porting.** Run the original on existing tests, representative sanitized inputs, and targeted edge cases. Compare return values, error types, ordering, post-call argument state, printed output, and other effects when observable. Exercise intentional failure paths as well as success. Check source-language semantics at the boundary: e.g., UTF-16 units vs. Unicode scalar values, integer overflow, NaN and signed zero, and ordered keys. Reserve some representative cases for final replay when practical.
3. **Port one unit.** Preserve caller signatures and keep generated bindings separate from hand-written logic. Treat the original as the oracle, including known bugs; fix them separately after parity. For a hot loop with one call per item across the bridge, benchmark moving the loop across in one batch rather than assuming a faster Rust function improves the application.
4. **Verify through the caller.** Confirm the original passes its replay, then replay the same cases against the port through its real binding or entry point. On mismatch, fix the port rather than editing the expected result, dropping cases, or widening tolerances. If the contract must differ, get approval for the exact exception or numeric tolerance and report it. If the original changes, refresh the baseline from the original and re-run parity. Run scoped formatting, Clippy, and tests; these do not replace differential replay.
5. **Measure and cut over with approval.** If speed is a goal, compare optimized builds on the real workload, including the bridge, and report whole-app results separately from per-call results. Verify against run-to-run noise before claiming a gain. Keep serving the original during shadow checks; don't duplicate externally visible writes. Switch one unit at a time with a tested way to revert. Remove the original only after the agreed cutover checks pass.

## Whole-application replacement

Keep unit replay, but also capture a black-box suite at the public boundary before replacing the application. Run the same suite against the original, intermediate wiring, and final standalone Rust build:

- **CLI:** arguments and stdin, stdout and stderr, exit status, and file changes in isolated working directories.
- **Server:** status, headers, and body, plus relevant state transitions. Use disposable test state and local sinks for outbound effects rather than repeating real writes or notifications.
- **Library:** behavior through public entry points and representative downstream callers.

Replay the original more than once when outputs vary. Control clocks, seeds, or fixtures where possible; normalize only fields known to vary and document why. Passing unit replay alone does not prove the replacement preserves the app's contract.

## Optional tooling

The [rust-anything CLI](https://github.com/erkamyaman/rust-anything) can plan a
migration, record and replay cases, build a bridge, check parity, and gate a
cutover. Use the installed CLI directly in Pi; no MCP or agent setup is required.
Check `rust-anything --help` and the relevant subcommand's `--help` for your
version. Get user approval before running a command that rewrites callers or enables a port. The workflow above works with existing project tests and benchmarks
if the CLI is not available.

## Sources

- [rust-anything migration skill](https://github.com/erkamyaman/rust-anything/blob/63d9199d0571f87016c71a14c0ed9003193594fe/skills/rust-anything/SKILL.md) and [whole-app replay](https://github.com/erkamyaman/rust-anything/blob/63d9199d0571f87016c71a14c0ed9003193594fe/docs/whole-apps.md).
- [fast-anything replay checks](https://github.com/EL4CTEO/fast-anything/blob/53161c9c9351e90c8fff2fcd8eb2bc31b0b79ef0/README.md#proof-not-vibes).
