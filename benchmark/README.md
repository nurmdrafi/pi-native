# benchmark/

Run the offline Freehand checks with `node benchmark/offline-six.mjs`. The
legacy filename is retained for existing callers. It builds Superbash with
cached Cargo dependencies and checks startup, search recovery, and patch
review. Add `--details` for the exact binary hash and fixture output. Offline
byte counts are not billed tokens.
Run `node benchmark/resource-compat-offline.mjs` to check prompt and skill
expansion with a local scripted provider and the wrapper shell tool.
The probe reports expanded text bytes and Pi's local token estimate. These
values exclude the rest of the request and do not represent billed usage.
See the [harness optimization checklist](HARNESS-CHECKLIST.md) for completed work, measured baselines, and next experiments. See the [December 16 native performance pass](runs/native-tools-perf-2026-12-16.md) for the seven-tool Mac audit and paired regression measurements. See the [per-competitor scorecard](competitor-scorecard.md) for measured gaps and unscored areas. See the [harness comparison plan](harness-comparison-plan.md) for controlled comparisons and correctness gates.

Suites live in per-arm directories; each arm owns its own `bench.mjs`, `results/` (raw NDJSON, one object per run) and a summary md per run tag. Some standalone performance runners remain in `tests/tools/bench/`; move one only when changing that suite, updating its scripts and references together. Keep CI assertions in `tests/` and historical results in place.

Before optimizing, record the objective, an independently checked expected result, and a run budget. Change one thing at a time; run baseline and candidate under matching conditions, and reject gains that fail output parity.

For model-driven changes, fix the task, grader, trial count, and pass threshold before running either arm. Run each trial in a fresh session with matching model and reasoning settings. Report passes out of trials for both arms. If the workflow retries, report how often at least one of `k` attempts passed (`pass@k`); if every run must work, report how often all `k` passed (`pass^k`). Keep deterministic tests as separate gates.

## Retained historical results

The native read/edit/write/outline benchmark executables were retired with the
tools on Freehand. Their result files and write-ups keep their original
labels. The old tool-path token benchmark, Phase 1/2 native-file replays,
and pre-rename pibash worker probe are no longer runnable from this
checkout. Their source and fixtures are retained at revision `7983101`
for historical reproduction; do not treat those older profiles as current
Freehand. Current
search recovery pages the saved log through Superbash and verifies every
match plus the original exit status. The upgrade replay grades three
Superbash-only read/edit/test repairs offline, with the permission gate enabled.

## operator-ui — command discovery

Run `node benchmark/operator-ui/bench.mjs`. This runs paired fresh Pi starts
with a credential-free scripted provider, checks equal startup prompt and tool
schemas, and reports startup p50/p95. It also compares command intent queries
with Pi's existing name completion. Neither arm measures terminal draw time or
a person's task completion time.
# Scope evidence and token accounting

The matched runner counts Pi input, cache-read and cache-write tokens together.
Missing usage on any assistant turn makes the total unknown. The scope check
also flags literal Python writes and relative shell redirections outside the
fixture. It cannot detect arbitrary scripts, variable paths, symlinks or
subprocess writes. Inspect traces before making safety claims.
