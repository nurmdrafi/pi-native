# Rust Tool Optimization Workflow

Purpose: change a native tool's hot path without changing its observable output.
Applies to every crate under `rust-tools/` — the parity and envelope contracts
differ per tool, the procedure does not.

Rule of thumb: the risky part of a native-tool optimization is never the speed,
it is the byte the refactor quietly stops emitting.

## 1. Model the cost before editing

Three numbers decide whether the work is worth doing:

- **fixed cost** — spawn plus protocol. Time the tool's no-op path; treat the
  smaller repeat as the floor (piread's `--version` costs ~3.1 ms).
- **slope** — time the same call over three input sizes (for example 2.5k, 25k,
  250k lines) and subtract. The slope is the only part code change can move.
- **share of budget** — when fixed cost dominates, the lever is the daemon and
  the dispatch ladder, not the algorithm.

A tool whose slope is invisible at real input sizes needs no optimization,
however satisfying the rewrite is. Write the three numbers down before touching
code; they are also the baseline the change is judged against.

### Attribute cost by stage

Use [The Rust Performance Book](https://nnethercote.github.io/perf-book/) as
this workflow's reference. Start with its [profiling chapter](https://nnethercote.github.io/perf-book/profiling.html):
sample a representative workload with an optimized build that retains line
information. Keep that build separate from the live binary. Check wall-clock
latency as well as CPU samples: waiting on a child or on I/O is not a Rust CPU
bottleneck. Use the book's techniques as candidates for measured hotspots, not
as changes to apply to every tool.

A single end-to-end number cannot tell you which stage to fix. Add temporary
in-process timers around the pipeline's stages, run the bench, then remove the
timers — the probe is scaffolding, the numbers are the output. This is how the
pibash rework below was aimed: three full-stream passes plus a per-line `String`
malloc showed up as stage costs, not as a vague "compression is slow".

Record which axis you are moving. Milliseconds and tokens are different goals:
the pibash head-tail strategy was chosen to cut *output bytes* (−98.3% for a 10k
line command), and that decision would look like a regression if judged only by
wall clock.

## 2. Freeze the current build

Keep the pre-change binary as the oracle. Build a scratch copy of the workspace
whose `members` lists only the crate under change, revert the candidate edits in
that copy, and build it in release mode. Without that binary, "output is
identical" is an opinion rather than a measurement.

## 3. Pin the seam's contract first

Write characterization tests that describe what the seam *produces*: input bytes
to output segments, input request to output envelope. Run them against the
unchanged code — they must pass before the swap and after it.

Put them where the seam lives (`src/*.rs` test module), not at the tool's edge:
the edge is already covered by the parity suites, and the edge will not tell you
*which* internal rule broke.

## 4. Change one seam

Keep struct names, method signatures and ownership; replace only the internals.
Prefer the smallest seam that contains the cost — one method of one type, so
every caller keeps receiving exactly the bytes it received before.

Never add a rule that special-cases an input shape inside accounting logic. Two
accounting rules for one quantity is how the compaction gap bugs shipped; the fix
was one consistent rule, not a third exception.

## 5. Verification ladder

Run in this order; each step catches a different class of mistake.

1. `cargo test -p <crate>` — unit plus characterization.
2. `cargo clippy -p <crate> --all-targets` — none of these crates allow dead code.
3. Release build, then install through `scripts/lib/install-native.sh`: it stages
   and renames (a live daemon keeps the old inode) and re-signs for macOS.
4. `npm run daemons:kill` — otherwise a running daemon serves the *previous*
   binary for the rest of the session.
5. `npm test` — parity suites against the built-in oracle, plus cross-layer tests.
6. `npm run typecheck`, `npm run doc:check` (the one pre-existing finding is the
   baseline), `npm run gate:eval` (92/92 fixtures, recovery 0.93).
7. `npm run audit:bin-diff` with the frozen binary as old and the new build as
   new; add `--serve` with a recorded request stream to cover the daemon path.

Step 7 is the only step that compares old against new directly. The parity
suites compare the new build against the built-in tool, which answers a different
question: both can be green while the new binary differs from the old one.

## 6. Measure honestly

Interleave the two builds (A/B/A/B per round) instead of running one and then the
other, and run the same binary twice to publish the noise floor beside the delta.
Single-run per-arm numbers swing 25-40% on a developer machine; without a floor
any claimed win is unfalsifiable.

Report slope changes separately from small-input latency. Small inputs are
fixed-cost dominated and will not move, which is correct rather than a failure.

## 7. Land

Changelog entry proposed, not written; no commit, tag or version bump without
explicit permission.

Worked examples (measured here): `rust-tools-optimization-examples.md`.

## Traps already paid for

- **Stale daemon.** After a reinstall the daemon keeps serving the previous
  binary; session audits then report phantom drift that looks like a regression.
- **Budget mismatch.** A compaction target must equal the consumer's cap
  (permission-gate H1: 40 lines / 2 KB) or the output is re-cut downstream and
  the savings never reach the model.
- **Per-line reads vs. chunked search.** Swapping per-line reads for a chunked
  buffer search helps only where the scan is the slope: measured ~15% on a
  250k-line read, zero below 25k lines.
- **Dead-after-the-scan state.** Before skipping work, prove nothing reads the
  state it maintained: `HeadTruncator::lines_seen` was bumped on every saturated
  line and never read again, which is what made the fast path byte-identical;
  verify it against the frozen binary, never by inspection alone.
- **Accounted vs. rendered lines.** Any line accounting must explain blank
  separators and trailing empty segments; those are the one-line drifts that made
  an elided line look covered.

## Related

- [rust-tools-architecture.md](rust-tools-architecture.md) — crate layout, dispatch ladder, envelopes.
- [Diagnosis and change discipline](../prompts/critical-thinking.md) — change ladder, root cause, deployment.
- `tests/README.md` — entry points for every audit and bench driver.
- [../research/piread-compaction-approaches.md](../research/piread-compaction-approaches.md) — compaction methods tried, with
  outputs and verdict.
- [../research/benchmark-observability.md](../research/benchmark-observability.md) — which per-call measurements to record
  (queue vs work time, raw vs output bytes) so the next optimization starts with
  data instead of a hunch.
- Rejected speed ideas, measured in this repo (mmap shared
  state, `repr(C)` cross-process struct, telemetry sidecar, binary context
  injection), each with the reason it failed.
