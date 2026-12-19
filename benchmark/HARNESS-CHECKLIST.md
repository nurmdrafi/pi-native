# Harness optimization checklist

Update this checklist when a change is verified. For each performance change, record the workload, sample size, before/after results, and any correctness tradeoff. Keep raw session contents and machine-specific paths out of reports.

## Done

- [x] **Warm tool baseline.** 100 timed calls per tool, after warmup, through isolated permission-gate hooks and native dispatch. One-line `piread`: 0.080 ms p50 / 0.120 ms p95. Trivial `pibash`: 2.013 ms p50 / 2.586 ms p95; native execution dominated. These are local fixture results, not model round-trip times.
- [x] **Session and tool audit.** 100 recent sessions: 12,474 calls, 12,471 results, 745 error results (291 gate blocks), and 417 recognizable advisory results. Logged usage: 11.86M input, 857.85M cache-read, and 4.93M output tokens. Read results accounted for about 9.81 MB of 14.67 MB of tool text. Cache reads count repeated prefixes, not unique tokens; UI-only warnings were outside the sample.
- [x] **Reader-bypass recovery.** Direct blocks suggest exact `piread` arguments for supported literal reads when they fit the message budget. Ambiguous reads and warning escalation keep the existing guidance. Block and approval rules were unchanged. [Gate code](../extensions/permission-gate/index.ts) · [Regression tests](../tests/gate/reader-bypass-error.test.mjs).
- [x] **Audit correctness.** `pidx` counts identical edit resends only after a recognized gate block (6 instead of 21 in the audited sample). The recovery audit matches the next assistant batch to its results rather than counting any next call as recovery. [Lifecycle report](../rust-tools/pidx/src/main.rs) · [Recovery audit](../tests/tools/audit/block-recovery.mjs).
- [x] **Startup and resume baseline.** Seven measured samples per case. Fresh-process SDK import: 341 ms median; gate import plus empty-session initialization: 91 ms median. Isolated gate session replay: 0.15 ms with no history, 6.19 ms for 500 read pairs, 62.97 ms for 5,000. This was not a full Pi startup or resume measurement.
- [x] **On-demand local skills.** All 31 local skills are eligible for model selection; only metadata is advertised, and bodies load on demand. The local formatted catalog grew from 4.18 KB to 20.24 KB by request. ECC was left unchanged. [Skill behavior](../docs/skills.md).
- [x] **Verification.** 67 gate and audit tests, 10 `pidx` tests, TypeScript, and whitespace checks passed. `rustfmt` was unavailable.
- [x] **Repeatable workflow audit.** `bin/pidx --report audit --max 100` reports aggregate token usage, tool outcomes and bytes, recognizable gate blocks and warnings, and next-batch recovery without printing payloads. One 100-session smoke run took 186 ms cold and 58 ms warm, reusing all 100 cached extracts and returning identical output. Eleven Rust and 12 Node tests passed. [Report usage and classification limits](../docs/native/pidx.md#recent-session-workflow-audit).

- [x] **Repeated edit anchors.** In 120 duplicate-insertion trials, a target-only edit safely refused; the shortest distinguishing neighbors from the original read made all 120 succeed without rereading. Updated the registered guidance, 99 → 90 UTF-8 bytes (excluding the separator), with no execution changes. [Compared with Oh My Pi](runs/edit-recovery-omp-2026-12-16.md#follow-up-a-concurrent-edit-inserts-an-identical-target).

## Next, in priority order

- [ ] **Measure whether exact hints reduce retries.** The 2026-11-29 audit scanned 984 stored sessions. Before the hint commit, 290 reader-bypass blocks occurred in 97 sessions; 10 fit the shipped hint parser and message budget, assuming historical files existed. By issuing model and command: `glm-5.3` had 5 `sed`, 3 `cat`, and 1 `head`; `deepseek-flash` had 1 `sed`. None logged a hint, a successful same-path/same-window read, or a same-family reblock in the next assistant batch. Only two sessions had post-commit assistant activity, with no reader-bypass blocks. Keep open until eligible blocks are observed after a confirmed reload; use actual hint text to identify exposure. A successful replacement read does not prove the original task recovered.

## Measured in this pass

See the [2026-11-29 measurements](runs/harness-results-2026-11-29.md) for workloads, sample sizes, and limits.

- [x] **Repeated or oversized reads.** Explicit windows accounted for 63% of successful read bytes in 100 sessions. On 24 known-span fixtures, 20-line windows used 58% fewer bytes than 53-line windows and retained all exact anchors. On 27 fixture lookups, fused hits beat separate search and read on bytes and calls. Use narrower requests when the needed span is known; no automatic cap or coverage change.
- [x] **Search output on the live corpus.** Seven fixed search tasks (`search-tokens/results/summary-2026-11-29-v1.md`): filtered lookups deliver the same bytes as the uncapped command (no change); the 2 KiB pibash budget cut broad listings 3–59x against the same command, a piread window cut a whole-file read 26x, and pidx's pointer cut a session-log grep 227x. Native total 7.3 KB against 217 KB legacy-capped. Tokens are chars/4 estimates; the pinned fixture guard is `npm run bench:model-visible`.
- [x] **Offline RPC startup and long-session resume.** Seven samples per arm. Full local profile: 227 ms median fresh, 232 ms after five read pairs, 350 ms after 5,000. The long-history gate comparison added about 94 ms. A prewritten compaction summary retained both task markers and reduced replay-context bytes by 99%; live summary quality and TUI readiness were not measured. Keep defaults unchanged.
- [x] **Slow tool tails.** Profiled cold startup, warm dispatch, forced fallback, large reads and edits, and concurrent shell calls. No fallback in 320 normal calls; 60 of 60 forced failures recovered. Largest p95s were 40 ms per concurrent shell call and 25 ms for a large fused read. No dispatch change.

## Scope decisions

- ECC skill filtering is out of scope. Do not trade correctness, approval checks, or diagnostics for lower latency.
- Keep the existing native architecture unless a representative workload shows a sustained bottleneck.
