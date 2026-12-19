# benchmark/

Run the six local profiles with `node benchmark/offline-six.mjs`. This builds
the wrapper's superbash, piread and piedit from cached Cargo dependencies and runs startup, visible
output, edit recovery, search, read, and patch checks without a remote model.
Use `node benchmark/offline-six.mjs --details` to include tool measurements and
the SHA-256 hashes of the binaries used. Offline byte counts are not billed tokens.
Run `node benchmark/resource-compat-offline.mjs` to check prompt and skill
expansion with a local scripted provider and the wrapper shell tool.
The probe reports expanded text bytes and Pi's local token estimate. These
values exclude the rest of the request and do not represent billed usage.
The visible-output guard compares actual bytes against its historical snapshot
and may fail when intentional recovery guidance adds bytes.

See the [harness optimization checklist](HARNESS-CHECKLIST.md) for completed work, measured baselines, and next experiments. See the [December 16 native performance pass](runs/native-tools-perf-2026-12-16.md) for the seven-tool Mac audit and paired regression measurements. See the [per-competitor scorecard](competitor-scorecard.md) for measured gaps and unscored areas. See the [harness comparison plan](harness-comparison-plan.md) for controlled comparisons and correctness gates.

Suites live in per-arm directories; each arm owns its own `bench.mjs`, `results/` (raw NDJSON, one object per run) and a summary md per run tag. Some standalone performance runners remain in `tests/tools/bench/`; move one only when changing that suite, updating its scripts and references together. Keep CI assertions in `tests/` and historical results in place.

Before optimizing, record the objective, an independently checked expected result, and a run budget. Change one thing at a time; run baseline and candidate under matching conditions, and reject gains that fail output parity.

For model-driven changes, fix the task, grader, trial count, and pass threshold before running either arm. Run each trial in a fresh session with matching model and reasoning settings. Report passes out of trials for both arms. If the workflow retries, report how often at least one of `k` attempts passed (`pass@k`); if every run must work, report how often all `k` passed (`pass^k`). Keep deterministic tests as separate gates.

## rss-arm — peak-RSS arm

`rss-arm/` measures whole-process peak resident memory (KiB) of the native tools (`bin/piread`, `bin/pibash`, `bin/piwrite`) against the pi built-in equivalents driven in-process by node, on identical frozen deterministic workloads (windowed read of a 150k-line corpus, a `seq 1 50000` stream capture, a 100 MB write). Linux samples peak RSS with `/usr/bin/time -v`; macOS uses `/usr/bin/time -lp` and converts bytes to KiB. The benchmark reports medians of interleaved warm runs and rerun spread. Run it:

    node benchmark/rss-arm/bench.mjs --selftest
    node benchmark/rss-arm/bench.mjs --full --tag v1   # appends per invocation; reruns accumulate for spread

Results: `rss-arm/results/results-<date>[-<tag>].ndjson`, summary `rss-arm/results/summary-<date>[-<tag>].md`, consolidated rows in `/tmp/bench-rss.ndjson`. macOS results include a `-darwin-<arch>` suffix so samples do not mix with Linux. Set `PI_RSS_OUTPUT_DIR` to an isolated directory for scratch fixtures and results, or `PI_DIST_TOOLS` to override the built-in comparison tools. A row labelled `node-core-equivalent` uses a Node-core replica, not the Pi tool. Runs exit nonzero if a measured sample fails. Methodology is documented in each summary.

## edit-recovery — correctness and bounded reads

Run `node benchmark/edit-recovery/bench.mjs 60` against the locally installed Pi and `piedit`. The deterministic pilot compares clean, ambiguous, and stale edits on synthetic files. It asserts unchanged bytes after rejection and the exact expected result after recovery, then reports tool calls, output bytes, and elapsed time. See the [first local report](runs/edit-recovery-2026-12-16.md) for the two-arm baseline and the [targeted-search follow-up](runs/edit-recovery-targeted-2026-12-16.md) for the matched-context grep comparison and trade-off. No model or external harness is invoked. Run `bash benchmark/edit-recovery/radii.sh 60` for the [context-width experiment](runs/edit-recovery-radii-2026-12-16.md).

## search-tokens — model-visible output arm

`search-tokens/` measures, per fixed search task on the live repo, the bytes and lines of tool output that reach the model through the native path (pibash's 40-line / 2 KiB budget, piread windows, pidx extract pointers) against the same command uncapped and the classic default command (`grep`, `find`, `cat`), raw and under the legacy built-in limits (last 2000 lines / 50 KiB). No LLM; the token column is the chars/4 estimate pibash reports. Run it:

    node benchmark/search-tokens/bench.mjs --selftest
    node benchmark/search-tokens/bench.mjs --tag v1   # appends per invocation

Results: `search-tokens/results/results-<date>[-<tag>].ndjson`, summary `search-tokens/results/summary-<date>[-<tag>].md`. For a pinned regression guard on synthetic fixtures use `npm run bench:model-visible -- --compare`; this arm answers the before/after question on real tasks instead.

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
