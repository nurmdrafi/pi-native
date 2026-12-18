# Native tools: performance

Historical dispatch latency, p50 ms. The `pibash`, `piread`, and `piedit` extensions use persistent workers, which amortize native process startup. This does not imply a win over the built-in in every workload or configuration. `piwrite` extension dispatch is one-shot only; the raw serve comparison below is not representative of it. Absolute numbers are wall-clock on one machine and move with hardware and load; the Δ column is the comparison that matters. In every table below, `built-in` / `oracle` names the same stock pi TypeScript tool the native tool replaces — the parity oracle the native path must byte-match. See [Context shaping](native-tools.md#context-shaping-what-enters-the-model) for profile differences. Direct tool-result bytes, projected model text, and provider tokens are separate measures. Sources: the `piread`, `piedit` and `pibash` rows are medians of three pinned runs on 2026-10-28 (records in [`benchmark/runs/`](../benchmark/runs); UTC dates), the `pidx` row is a live cold/warm run on the same day — regenerate with `npm run bench:piread`, `npm run bench:piedit`, `npm run bench:pibash`.

| Tool     | Replaces        | Representative case                 | built-in p50 | native p50   | Δ p50     |
| -------- | --------------- | ----------------------------------- | -----------: | -----------: | --------- |
| `piread` | built-in `read` | one-line file                       | 0.300 ms     | 0.087 ms     | **−0.21** |
| `piread` | built-in `read` | 2500-line window                    | 0.782 ms     | 0.389 ms     | **−0.39** |
| `piedit` | built-in `edit` | mid exact (1800 B)                  | 0.820 ms     | 0.330 ms     | **−0.49** |
| `piedit` | built-in `edit` | 1 MiB file (588,890 B)              | 99.232 ms    | 36.392 ms    | **2.7×**  |
| `pibash` | built-in `bash` | `printf`                             | 5.095 ms     | 3.174 ms     | **−1.92** |
| `pibash` | built-in `bash` | `seq 50000`                          | 18.204 ms    | 12.567 ms    | **−5.64** |
| `piwrite` | built-in `write` | 4 KiB raw CLI one-shot (historical) | 0.283 ms | 6.262 ms | +5.979 ms |
| `piwrite` | built-in `write` | 4 KiB raw CLI serve (unused by extension) | 0.283 ms | 0.136 ms | −0.147 ms |
| `pidx`   | Node log parser | 511 sessions / 110 MB (cold → warm) | —            | 2.1 s → 28 ms | **n/a**   |

`pibash` was the one tool with a class above its oracle until 2026-10-28. Original regression (2026-10-17): +3.57 ms at p50, widening with output size — the envelope shipped the payload twice (`content[0].text` + `structuredContent.output`), structural and parity-pinned. **Fixed since** (single-materialization envelope, copy-on-write compression stages, one shared line split — see [Rust Tools Architecture](native-tools.md#rust-tools-architecture) § superbash; `rust-tools/superbash/bench-seq50000.mjs`): daemon p50 15.78 → 13.46 ms on 2026-10-19, wire bytes unchanged, parity pinned. Re-audited 2026-10-26: the residual was +0.66/+0.85 ms — the parity-pinned envelope plus the Tier-1 compression pre-pass, work the built-in never does (the in-process oracle arm also skips the serialization a real session pays). That was accepted at the time and is **resolved on 2026-10-28**: every class now sits below the built-in oracle (`seq 50000` −5.64 ms, `large-blob` −3.02 ms). One thing did turn out droppable on 2026-10-28: `OutputAccumulator::append_decoded_text` scanned every chunk three times (`match_indices`, then `matches().count()`, then `rfind`); the count now comes out of the loop that already visits the newlines. Byte-identical output (15-file `cat` corpus plus `seq 50000`, path/timing fields excluded), **−0.87 ms on `seq 50000`** (12.71 → 11.84 ms median, 5 interleaved pinned rounds, ~7%), unchanged at `seq 2500`. The stage split on 489 KB / 50k lines is now `append` 3.2 ms, `head_tail` 2.7 ms, `split_lines` 1.6 ms, snapshot 0.1 ms — no single dominant stage left. `pidx` is a daemonless one-shot CLI, so it has no oracle/daemon split; its figures are a live cold/warm run on this repo's corpus and have no committed bench file yet. Re-measured 2026-10-28 (511 sessions / 110 MB, pinned): full re-parse 2.1 s, warm run 28 ms. The warm path previously rewrote the 15 MB extract file on every call — the store is unchanged, so that file is unchanged too, and an up-to-date file is now left untouched (444 → 28 ms median, 3 rounds; ~16x).

### Run-to-run stability (piread, 2026-10-28 pinned rerun)

Method: stale `--serve` daemons killed, each bench pinned to one core (`taskset -c 3`), three sequential runs, per-arm median below. Pinning cut the oracle arm's spread on `lines2500` from 0.99–1.32 ms to 0.76–0.80 ms, which is what makes the Δ quotable: it is now −0.39 ms ± 0.01 across runs, against −0.46 to −0.80 when the runs float across cores. The daemon leads the oracle on every corpus in every run; the closest call is `bytes60k` (−0.03 ms), where both arms are doing the same 60 KB of I/O.

| corpus | built-in p50 | daemon p50 | Δ p50 | one-shot p50 |
| --- | ---: | ---: | ---: | ---: |
| one-line | 0.300 | 0.087 | **−0.21** | 3.53 |
| crlf | 0.297 | 0.072 | **−0.23** | 3.40 |
| unicode | 0.284 | 0.071 | **−0.21** | 3.43 |
| long-lines | 0.287 | 0.098 | **−0.19** | 3.48 |
| lines2500 | 0.782 | 0.389 | **−0.39** | 4.03 |
| bytes60k | 0.479 | 0.449 | **−0.03** | 4.41 |
| head60k | 0.380 | 0.165 | **−0.22** | 4.02 |

Daemon peak RSS ~2 MB (vmhwm, Linux probe); one-shot pays the spawn floor every call — ~3.3–3.5 ms on the 2026-10-28 host, 1.9–2.1 ms on the quieter 2026-10-26 host.

**Scan rework (2026-10-28).** `piread` no longer calls `read_until` per line: it searches
each fill buffer with `memchr`, and once the head buffer is saturated it counts later
selected lines without decoding them. Output is byte-identical (128 corpus × argument cases,
CLI and daemon). None of the corpora above moves, because they are all ≤2,500 lines /
60 KB and the run is I/O-bound at that size; large reads do: 250,000 lines / 5.7 MB went
from 15.7 ms to 7.9 ms median (interleaved A/B, 5 rounds).

<details>
<summary>Per-tool detail</summary>

**piread** vs the built-in `read` (N=200/arm, 10 warmup; p50 ms):

| corpus | built-in `read` p50 | `piread` daemon p50 | `piread` one-shot p50 | Δ p50 |
| --- | ---: | ---: | ---: | ---: |
| one-line | 0.130 | 0.052 | 1.921 | −0.078 |
| crlf | 0.133 | 0.041 | 1.894 | −0.092 |
| unicode | 0.128 | 0.042 | 1.884 | −0.086 |
| long-lines | 0.129 | 0.046 | 1.881 | −0.083 |
| lines2500 | 0.361 | 0.179 | 2.053 | −0.182 |
| bytes60k | 0.221 | 0.170 | 2.066 | −0.051 |
| head60k | 0.182 | 0.064 | 1.896 | −0.118 |

`piread` is **byte-identical** to the built-in `read` on every text case that fits the model-visible budget (see `npm run bench:model-visible:compare`); larger reads are head-tail compacted by default, so their content is a bounded window rather than the full 2000-line cap — set `PI_READ_COMPRESS=0` to restore exact parity. The daemon path wins on every corpus (~3.4x on small reads, ~2.3x on 2,500 lines in the 2026-10-28 rerun), and the one-shot path pays the spawn floor.

**piedit** (N=100/arm; median of three pinned runs on 2026-10-28; oracle vs piedit p50 ms):

| corpus | bytes | built-in p50 | piedit p50 | Δ p50 |
| --- | ---: | ---: | ---: | ---: |
| small-exact | 17 | 0.567 | 0.302 | −0.265 |
| mid-exact | 1800 | 0.820 | 0.330 | −0.490 |
| mid-multi | 1800 | 0.718 | 0.353 | −0.365 |
| fuzzy-trailing-ws | 30 | 0.609 | 0.254 | −0.355 |
| multiline-block | 18890 | 2.445 | 1.033 | −1.412 |
| large-1mib | 588890 | 99.232 | 36.392 | −62.840 |

The third run of that set overlapped a host load spike — spawn floor 3.6 → 5.3 ms — and inflated
both arms by ~40%; the medians above absorb it, and `large-1mib` held at 34–37 ms through all
three, which is the diagnostic that it measures I/O rather than the edit path. An earlier
quiet-host run recorded 4.2 ms for that class against today's 36 ms for identical code, because
that class writes the file and prints ~1.2 MB of `baseContent`+`newContent` per call. Stage timers
on 589 KB put the in-process work at ~5.7 ms (envelope 2.3 ms, apply 2.7 ms, scans 0.7 ms); the
rest is read, write and stdout.

**pibash** (N=60/arm; oracle vs daemon p50 ms; median of three pinned runs on 2026-10-28) — [../benchmark/runs/pibash-microbench-2026-10-27.md](../benchmark/runs/pibash-microbench-2026-10-27.md):

| command class | built-in p50 | pibash p50 | Δ p50 |
| --- | ---: | ---: | ---: |
| true | 5.202 | 3.070 | −2.13 |
| printf | 5.095 | 3.174 | −1.92 |
| rg-version | 6.837 | 4.778 | −2.06 |
| seq1000 | 5.590 | 3.844 | −1.75 |
| seq2500 | 7.149 | 4.658 | −2.49 |
| seq50000 | 18.204 | 12.567 | −5.64 |
| large-blob | 9.400 | 6.377 | −3.02 |
| stderr-mix | 6.005 | 3.019 | −3.00 |
| exit-nonzero | 5.592 | 2.881 | −2.71 |

Every class is now below the oracle, including `seq 50000` and `large-blob`, which were the two
above it in the 2026-10-26 audit; the host is slower overall (spawn floor ~5.0 ms here vs ~1.9 ms
then), so compare the Δ within a run, not the absolutes across audits.

2026-11-09 RSS rework + recovery pass ([record](../benchmark/runs/pibash-rss-rework-2026-11-08.md);
one-shot, frozen pre-rework binary vs reworked binary, same host): peak RSS on large outputs is
now O(budget) — 100 MB `yes` 924.8 MB → 6.0 MB, slope 18 B/line → flat. The initial wall cost on
windowed classes (`seq 50000` p50 10.8 → 15.3 ms, 32 MiB throughput 139.3 → 117.9 MB/s) was
recovered by the allocation-free walker and the ≤ 16 MiB materialize hybrid: `seq 50000` and the
≤ 10 MB classes at oracle parity, 32 MiB 128.6 MB/s (−11 %), 100 MB `yes` wall −42 %, 100 MB
uniform +19-27 % (streaming bookkeeping); cold start flat (4.36 → 4.28 ms).

Spawn floor per session: ~5.0 ms on the 2026-10-28 host (paid once, not per call). Daemon RSS is reported on Linux by the RSS-rework record (100 MB `yes` peak 903.0 → 4.9 MiB, 3.1 MiB retained after 5 s); the resident-set probe used by `piread`/`pibash` benchmarks reads `/proc`, so it is Linux-only and is skipped elsewhere.

</details>

## Phase 1 broad-read trial (2026-12-02)

**Decision: keep the trial off by default.** All 24 GPT-6 Luna tasks passed exact reply and file checks. The smaller first result did not reliably reduce task-level input after paging and changes in tool choice. This compares two native profiles, not native versus built-in.

The [replay runner](#phase-1-adaptive-replay-setup) used six synthetic tasks, two paired runs per task with opposite arm orders, `openai-codex/gpt-6-luna` at low thinking, and a matched short cache policy. Anchor Guard and its region check were enabled in both arms. The model chose its own reads; only four pairs used successful broad reads in both arms. That subset is descriptive, not an independent workload. The other pairs remain in the all-task results. Cached reads totaled 10,112 → 12,800 tokens, with no cache writes logged in either arm.

| Metric | All 12 pairs | Four pairs with broad reads in both arms |
| --- | ---: | ---: |
| Successful broad-read bytes, including pages | 7,877 → 10,382 (+31.8%) | 7,877 → 7,515 (−4.6%) |
| All `piread` text bytes | 33,218 → 27,830 | 13,901 → 8,777 |
| All `piedit` text bytes | 198 → 198 | 50 → 50 |
| Median paired total input change | 0.0% | −16.0% |
| p90 paired total input change | +23.4% | +19.5% |
| Median paired uncached input change | 0 tokens | −205.5 tokens |
| p90 added read calls | +2 | +1 |
| Maximum input context | 2,981 → 2,121 tokens | 2,981 → 1,991 tokens |

Total input is uncached input plus cache reads and writes. Percent change is computed per pair before taking the median or nearest-rank p90. Read counts include errors; both arms start from a clean fixture, so pairing read counts also gives added follow-ups. The four matched first broad results fell from 7,877 to 3,526 bytes, but three trial reads directly followed their own continuation metadata. Other follow-ups are not assumed to be continuations. One trial re-read was blocked by Token Economy; each arm also had one incompatible `hits`/window request. All recovered. No wrong edits, false coverage, or stranded continuations were observed. Offline tests also exercised an omitted anchor after restart and confirmed the targeted window unblocked the edit.

Per-pair receipts, control → trial (zero broad bytes means no successful broad call):

| Pair | Broad bytes | Uncached input | Total input | Read calls |
| --- | ---: | ---: | ---: | ---: |
| discovery-1 | 1452 → 762 | 1709 → 1435 | 1709 → 1435 | 1 → 1 |
| continuations-1 | 3486 → 5356 | 3830 → 3693 | 7670 → 6381 | 3 → 4 |
| dense-sparse-hits-1 | 0 → 0 | 2456 → 2456 | 2456 → 2456 | 2 → 2 |
| debugging-window-1 | 0 → 0 | 1687 → 1687 | 1687 → 1687 | 1 → 1 |
| multi-anchor-edit-1 | 0 → 0 | 5211 → 3863 | 6363 → 6423 | 3 → 3 |
| resume-edit-1 | 0 → 750 | 5959 → 6201 | 5959 → 7353 | 3 → 4 |
| discovery-2 | 1452 → 762 | 1709 → 1435 | 1709 → 1435 | 1 → 1 |
| continuations-2 | 0 → 1367 | 4438 → 5873 | 4438 → 8945 | 3 → 5 |
| dense-sparse-hits-2 | 0 → 0 | 2456 → 2456 | 2456 → 2456 | 2 → 2 |
| debugging-window-2 | 0 → 0 | 1687 → 1687 | 1687 → 1687 | 1 → 1 |
| multi-anchor-edit-2 | 1487 → 635 | 2274 → 4445 | 4578 → 5469 | 2 → 3 |
| resume-edit-2 | 0 → 750 | 3965 → 5075 | 6781 → 7379 | 2 → 4 |

The broad-read reduction missed the 25% threshold. Across all tasks, the median total input was unchanged and p90 added reads exceeded one. Keep validated coverage handling for sessions recorded with the trial. Do not combine this result with the historical chart workloads. Measure Phase 2 separately with Phase 1 off.

## Phase 2 whole-result budget trial (2026-12-04)

**Decision: keep the trial off by default.** The trial arm met every budget and correctness clause of the agreed rule, but the median paired total input rose by 8.3%, and the rule requires it not to rise.

The runner (`tests/tools/bench/phase2-replay.mjs`, report from `phase2-replay-report.mjs`) reused the six Phase 1 tasks with two paired runs per task and opposite arm orders: 24 tasks, `openai-codex/gpt-6-luna` at low thinking, primary session, Phase 1 profile off in both arms. `PI_FINAL_TOOL_BUDGET=1` was the only environment difference; a startup probe confirmed that before the first paid call. Under that flag the permission gate bounds each complete result, notices included, to 2,048 bytes or 40 lines for shell output and 8,192 bytes or 300 lines for reads, admits a late notice only when the whole result still fits, and records the certified span in `details.finalRead`. Native `piread` and `pibash` reserve their footers under the same switch. The run measured revision `45ca553` plus the working tree (diff SHA-256 `5eb9914d`), before the resume-hydration fix in finding 1.

Offline smoke came first. The control arm overran on every fixture (one or two results each) and the trial arm fitted every result and certified its plain reads; the resumed edit on an omitted line blocked once in the trial arm only, which led to finding 1. After that fix the smoke was repeated and both arms block the edit once.

| Metric | All 12 pairs | 3 pairs with control overruns |
| --- | ---: | ---: |
| Overrunning results | 3 → 0 | 3 → 0 |
| All `piread` text bytes | 189,542 → 167,814 (−11.5%) | 60,136 → 47,646 (−20.8%) |
| Read calls, errors included | 33 → 36 | 10 → 9 |
| Overlapping re-reads (half the lines already shown) | 6 → 4 | 3 → 0 |
| Median paired total input change | +8.3% | −1.7% |
| p90 paired total input change | +63.8% | +64.0% |
| Median paired uncached input change | +452 tokens (+7.4%) | +133 tokens (+1.4%) |
| p90 paired added read calls | +1 | +1 |
| Maximum input context | 9,930 → 8,364 tokens | 8,544 → 5,938 tokens |
| Tasks passed | 9 → 9 | 2 → 2 |
| Anchor Guard validation blocks | 2 → 1 | 0 → 0 |

Total input is uncached input plus cache reads and writes. Percent change is computed per pair before taking the median or nearest-rank p90. Both arms together used 108 model calls, 216,046 uncached and 126,720 cached input tokens, 3,447 output tokens and $0.0245 logged (`scripts/session-cost.mjs`); no cache writes were logged. The batch ran for about 5 minutes.

Three pairs failed in both arms with the same final state, so none is attributable to the flag. In discovery-1 the model read the whole file, tried the hits patterns `route=promoted` and `route=`, and answered `unknown,unknown`; discovery-2 passed in both arms once the model narrowed its pattern to `promoted`. In both resume-edit runs the model added a second `standby_workers=3` line instead of changing the existing value. Each failed pair used more input in the trial arm.

A scripted audit of the 24 session logs found no applied edit anchored on a line the model had never been shown (four applied edit calls per arm, three anchors each in the multi-anchor tasks). All 15 trial `finalRead` certifications matched the rendered text and the omitted ranges. No continuation pointer was cut or blocked: the control arm issued 7 continuation footers and the trial arm 4, none was followed by a read at the named offset and none was blocked. Four results were capped, two per arm, all match-everything `hits: "route="` results in the discovery tasks; no window read lost its continuation pointer.

Per-pair receipts, control → trial (after finding 3):

| Pair | Overruns | Read bytes | Read calls | Uncached input | Total input | Passed |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| discovery-1 | 1 → 0 | 16612 → 16388 | 3 → 4 | 8949 → 14087 | 11637 → 19079 | FAIL → FAIL |
| continuations-1 | 0 → 0 | 32599 → 27083 | 4 → 4 | 18286 → 17057 | 25966 → 24481 | ok → ok |
| dense-sparse-hits-1 | 0 → 0 | 4922 → 4922 | 2 → 2 | 3838 → 2684 | 3838 → 3836 | ok → ok |
| debugging-window-1 | 1 → 0 | 24464 → 12536 | 4 → 2 | 9558 → 8616 | 22230 → 8616 | ok → ok |
| multi-anchor-edit-1 | 0 → 0 | 15752 → 15753 | 3 → 2 | 8745 → 13516 | 16425 → 13516 | ok → ok |
| resume-edit-1 | 0 → 0 | 8174 → 10786 | 2 → 3 | 9506 → 7814 | 15138 → 19718 | FAIL → FAIL |
| discovery-2 | 1 → 0 | 19060 → 18722 | 3 → 3 | 9324 → 9457 | 14700 → 14449 | ok → ok |
| continuations-2 | 0 → 0 | 24410 → 18774 | 3 → 5 | 11044 → 12822 | 16036 → 26262 | ok → ok |
| dense-sparse-hits-2 | 0 → 0 | 10552 → 4922 | 2 → 2 | 6660 → 3835 | 6660 → 3835 | ok → ok |
| debugging-window-2 | 0 → 0 | 14019 → 16280 | 2 → 3 | 5787 → 6558 | 8987 → 13086 | ok → ok |
| multi-anchor-edit-2 | 0 → 0 | 15753 → 13290 | 2 → 3 | 5968 → 8099 | 13520 → 15779 | ok → ok |
| resume-edit-2 | 0 → 0 | 3225 → 8358 | 3 → 3 | 4263 → 9573 | 9895 → 15077 | FAIL → FAIL |

The budget clause passed: zero trial overruns against three in control, 397 overrunning bytes removed. Six pairs used less total input in the trial arm and six used more, from −61.2% to +64.0%. Restricted to the nine pairs that passed in both arms the median is −1.7% with p90 +63.8%; that subset is descriptive, not the rule. Leave the switch off by default. Before another promotion attempt, repeat the noisy pairs with more than two runs per task, as replay step 2 of the plan asks, and reword or replace discovery and resume-edit, which failed in both arms regardless of the flag.

### Findings recorded during the trial

1. **Resume hydration ignored compaction omissions (fixed after the measurement).** The legacy `session_start` hydration in `extensions/permission-gate/index.ts` certified a replayed whole-file read as lines 1 to end whenever the stored text carried no truncation notice, and a replayed window as its full width, without reading `details.compaction.omissions`. After resume, an edit anchored on an omitted line passed Anchor Guard. The trial arm was protected because it reads `details.finalRead` first. The control arm of resume-edit-1 showed it live: lines 1–84 were certified although 56–74 had been omitted, and only the choice of a visible anchor kept the edit legitimate. Hydration now runs the same `renderedCoverageFromBlocks` walk as the live path and records the gap. Two gate cases in `tests/gate/cases/rules/editAnchorGuard/compaction-gap.mjs` cover a visible anchor and an omitted anchor after resume, and the offline smoke now requires the block in both arms. The fix landed after the paid run, so the control arm above still measures the prior behaviour.
2. **Capped hits results pointed at a sequential remedy (fixed before the measurement).** A fused hits result over the read budget ended with `offset=1 and limit=1; use byte slices`, which has no meaning for a hits result. The footer now reads `narrow hits with offset/limit=null, or switch to an offset/limit window with hits=null`. It belongs to the whole-result budget, so only the trial arm shows it; in trial discovery-1 the model narrowed its pattern on the next call. Gate case: `tests/gate/final-tool-budget.test.mjs`.
3. **The report counted the stages before a resume twice (fixed).** `phase2-replay-report.mjs` summed per-stage totals, while the runner collects every stage from the cumulative session file, so the four resume tasks counted their first stage twice in both arms. `taskTotals` now reads the final stage. The all-pairs median and p90 did not move; resume-edit-1 changed from +24.9% to +30.3% and resume-edit-2 from +55.7% to +52.4%. The corrected totals reconcile with `scripts/session-cost.mjs`. The Phase 1 table above came from a different aggregation and its resume rows were not re-checked.

### Rerun of discovery and resume-edit (2026-12-04)

Replay step 2 of the plan: repeat the two noisy tasks with six pairs each, after rewording their prompts (discovery now names the `promoted_endpoint=` / `fallback_endpoint=` key pattern; resume-edit says both settings already exist, one line each, change in place). Fixtures and oracles are unchanged. `node tests/tools/bench/phase2-replay.mjs --run --only=discovery,resume-edit --pairs=6` ran 24 tasks under the first batch's protocol: `openai-codex/gpt-6-luna` at low thinking, Phase 1 profile off in both arms, `PI_FINAL_TOOL_BUDGET=1` the only difference, pair order counterbalanced as in the base schedule. It measured revision `45ca553` plus the working tree (diff SHA-256 `0e9c29d7`), so findings 1 to 3 are included. All 24 tasks passed; no result overran in either arm, so the control-overrun subset is empty. Both arms used 120 model calls, 177,661 uncached and 141,568 cached input tokens, 3,616 output tokens and $0.0207 logged; about 6 minutes.

| Metric | All 12 pairs | discovery, 6 pairs | resume-edit, 6 pairs |
| --- | ---: | ---: | ---: |
| Overrunning results | 0 → 0 | 0 → 0 | 0 → 0 |
| All `piread` text bytes | 118,208 → 143,114 (+21.1%) | 56,138 → 63,749 (+13.6%) | 62,070 → 79,365 (+27.9%) |
| Read calls, errors included | 32 → 40 | 11 → 12 | 21 → 28 |
| Total input, summed | 136,995 → 182,234 (+33.0%) | 37,211 → 42,033 (+13.0%) | 99,784 → 140,201 (+40.5%) |
| Median paired total input change | +0.7% | −0.8% | +26.1% |
| p90 paired total input change | +231.9% | +261.6% | +231.9% |
| Median paired uncached input change | +60.3% | +60.3% | +40.3% |
| Median paired added read calls | 0 | 0 | +1.5 |
| p90 paired added read calls | +2 | +1 | +3 |
| Maximum input context | 4,594 → 7,611 tokens | 3,627 → 3,614 tokens | 4,594 → 7,611 tokens |
| Tasks passed | 12 → 12 | 6 → 6 | 6 → 6 |
| Gate blocks by cause | none | none | none |

**The finding holds for resume-edit and not for discovery; neither falls, so the verdict stands.** The reworded prompts removed the shared failures of the first batch: discovery and resume-edit pass in both arms. Under the flag resume-edit still costs more: five of six pairs used more total input (+1.9% to +231.9%, one pair −42.6%), the trial arm issued a third more read calls (21 → 28) and its largest context grew from 4,594 to 7,611 tokens, with no overrun in either arm to show for it. Discovery is flat: four pairs sit within 0.8% of control, at 26 to 55 tokens lower in the trial arm, and the other two are not flag effects. discovery-5 is −38.9% because the trial arm issued its two reads in one turn (two model calls instead of three). discovery-4 is +261.6% because the provider under-reported the control arm: one read and two model calls with a first-call context of 1,357 tokens, below the 3,200-token system prompt, against 3,600 tokens in every other first call. Across all 12 pairs six used less total input and six more; the all-pairs median of +0.7% mixes a flat task with a rising one and is not a promotion signal. The rule needs a median fall of 10% across all six tasks; these two show −0.8% and +26.1%.

Per-pair receipts, control → trial:

| Pair | Overruns | Read bytes | Read calls | Uncached input | Total input | Total input change | Passed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| discovery-1 | 0 → 0 | 10715 → 10616 | 2 → 2 | 4367 → 7001 | 7055 → 7001 | −0.8% | ok → ok |
| resume-edit-1 | 0 → 0 | 13389 → 13572 | 4 → 6 | 5772 → 13656 | 21900 → 28376 | +29.6% | ok → ok |
| discovery-2 | 0 → 0 | 10715 → 10669 | 2 → 2 | 4367 → 7029 | 7055 → 7029 | −0.4% | ok → ok |
| resume-edit-2 | 0 → 0 | 10961 → 7818 | 4 → 3 | 10560 → 6497 | 19776 → 11361 | −42.6% | ok → ok |
| discovery-3 | 0 → 0 | 10715 → 10616 | 2 → 2 | 4367 → 4313 | 7055 → 7001 | −0.8% | ok → ok |
| resume-edit-3 | 0 → 0 | 8256 → 24105 | 4 → 7 | 6591 → 23185 | 13503 → 44817 | +231.9% | ok → ok |
| discovery-4 | 0 → 0 | 2563 → 10616 | 1 → 2 | 1936 → 7001 | 1936 → 7001 | +261.6% | ok → ok |
| resume-edit-4 | 0 → 0 | 10823 → 10918 | 3 → 3 | 8433 → 8743 | 16625 → 16935 | +1.9% | ok → ok |
| discovery-5 | 0 → 0 | 10715 → 10616 | 2 → 2 | 7055 → 4313 | 7055 → 4313 | −38.9% | ok → ok |
| resume-edit-5 | 0 → 0 | 10823 → 16986 | 3 → 4 | 7531 → 12102 | 16619 → 24774 | +49.1% | ok → ok |
| discovery-6 | 0 → 0 | 10715 → 10616 | 2 → 2 | 4367 → 7000 | 7055 → 7000 | −0.8% | ok → ok |
| resume-edit-6 | 0 → 0 | 7818 → 5966 | 3 → 5 | 5217 → 6258 | 11361 → 13938 | +22.7% | ok → ok |

## Phase 3 startup prefix (2026-12-04)

`tests/tools/bench/startup-prefix.mjs` measures what every first model call pays before any user text: the UTF-8 bytes of each prompt section and each tool schema in the session's first system message, read back from what Pi persisted for the provider (`docs/session-format.md`: `sections` by name, `toolsAdded`). Tool bytes are Pi's persisted definitions (name, description, parameters, flags); the wire format differs by provider. The default mode starts `pi` once in a scratch cwd and session dir against this agent dir with the local scripted provider (`bench-local-provider.ts`, no HTTP, one short answer) and measures that session; `--session <file>` measures an existing one, `--baseline <file>` prints per-row deltas and exits 1 on growth. `scripts/context-budget.mjs` stays the static estimate from sources (chars, fake pi); this is the rendered result. Two live runs give identical bytes. `replayPrompt` applies the later system messages in order and yields the prompt and tools the model sees after `/pidx on`, `/pidx off` or a resume.

**Baseline, before Phase 3** (`tests/tools/bench/startup-prefix.baseline.json`, revision `45ca553` plus the working tree, `pidx` registered unconditionally): sections 8,055 B plus tool schemas 4,877 B = 12,932 B, about 3,233 tokens at 4 B/token. For scale, the first request of each rerun task above carried 3,600 to 3,627 input tokens, so the prefix is about nine tenths of a first call.

| Section | Bytes | | Tool schema | Bytes |
| --- | ---: | --- | --- | ---: |
| `preamble` | 126 | | `pibash` | 837 |
| `tools` | 245 | | `pidx` | 1,437 |
| `rules` (active tools' prompt guidelines) | 1,209 | | `piedit` | 1,349 |
| `docs` | 1,329 | | `piread` | 853 |
| `project_context` (AGENTS.md) | 5,104 | | `piwrite` | 401 |
| `cwd` (scratch path) | 42 | | | |

**Step 1, `pidx` opt-in.** `extensions/pidx/index.ts` now registers the tool with `defaultActive: false` and adds `/pidx on|off|status` (bare `/pidx` toggles; an unknown argument is a usage note and changes nothing). `on` calls `setActiveTools` with `pidx` added and `off` without it; neither executes the tool, scans session logs or touches the cache, and `execute`, the parameter guards and the sandbox are unchanged. `--tools +pidx`, `"defaultTools": ["+pidx"]` and a subagent definition's `tools:` list still start it on. The measured prefix drops by the schema (1,437 B) and by the tool's one guideline line in `rules` (76 B): 12,932 → 11,419 B, −1,513 B or −11.7%.

Pi records the change in the session itself: the first request after `/pidx on` persists a system message with `toolsAdded: [pidx]` and a re-sent `rules` section, the first request after `/pidx off` one with `toolsRemoved: [pidx]`, and a resumed session replays both, so activation and withdrawal survive a resume and a new session starts without `pidx`. A command on its own persists nothing, because no request follows it in that process. `tests/tools/bench/pidx-activation.test.mjs` drives the real `pi --mode rpc` with the scripted provider and the real extensions and checks exactly that sequence from the session file; `tests/unit/pidx-params.test.mjs` covers the command against a fake API. Two things to know: the repo's `node_modules/@earendil-works/pi-coding-agent` was a stale 1.5.2 copy while the `pi` bin is 1.8.0, so the test spawns the bin rather than importing `RpcClient` (`scripts/link-pi.mjs`, run by `npm run typecheck`, refreshes the link); and `--mode json` runs each prompt in a fresh process, so it cannot exercise a command followed by a request.

**Step 4, `AGENTS.md` slimming and restructuring.** Rules a hook already enforces left the always-on file, each with the mechanism that enforces it: the 150K/compaction sentence (CN, the cadence nudge in `extensions/permission-gate/index.ts`, fires once at 120 turns or 150K context tokens with the same instruction and resets on compaction), "Work linearly unless the user enables delegation" (`extensions/subagents/index.ts` keeps the spawn tools inactive in a top-level session until `/subagents on`, a `/subagents <agent>` spawn or `PI_SUBAGENTS=1`, and the `agents/*.md` sandboxes list no spawn tools) and "never commit or push the log" (`.gitignore` ignores `lessons/harness.ndjson`). The table labels lost their filler ("Guidance on ... or"), `rules/tool-use.md` (a 504 B index, two of whose four rows repeated the table) was dissolved into direct `file-lookup.md` and `bash.md` rows, `rules/change-rules.md` was folded into `rules/critical-thinking.md` (one row instead of two) and the unreferenced `rules/permission-gate.md` pointer file was deleted; the NDJSON/append-only log line moved to the merged file. Cuts total 396 B. Against them the new "Avoiding AI slop" section (twelve one-line rules, kept always visible by user decision) adds 1,369 B, so `AGENTS.md` nets 4,930 → 5,903 B and `project_context` 5,104 → 6,077 B; the slimming without that section is 11,023 B by arithmetic, not a separate run. Safeguards (Safety, review before lint, the three-edits stop, the 30-minute ask) are byte-identical to before.

**Step 5, final numbers (2026-12-04).** Same live measurement against the baseline:

| Section | Bytes | | Tool schema | Bytes |
| --- | ---: | --- | --- | ---: |
| `preamble` | 126 | | `pibash` | 837 |
| `tools` | 245 | | `pidx` | 0 (opt-in) |
| `rules` | 1,133 | | `piedit` | 1,349 |
| `docs` | 1,329 | | `piread` | 853 |
| `project_context` (AGENTS.md) | 6,077 | | `piwrite` | 401 |
| `cwd` (scratch path) | 42 | | | |

Sections 8,952 B plus tool schemas 3,440 B = 12,392 B, about 3,098 tokens at 4 B/token: −540 B or −4.2% from the 12,932 B baseline, and +973 B from the 11,419 B after step 1, all of it the slop section. `node scripts/agents-lint.mjs`: 24 bullets, 0 duplicate pairs, 0 contradictions, no missing references, no scope leaks, roster tables unchanged. `node --test` over `startup-prefix.test.mjs`, `pidx-params.test.mjs` and `pidx-activation.test.mjs`: 24/24. `scripts/context-budget.mjs` now reports `agentsMdChars 5903 > 5300`, a ceiling that predates the slop section; raise it with this measurement or move the section to `rules/` (about 100 B for a table row) — an open decision. Its other failure, `modelInvocableSkills 32 > 0`, is the `firecrawl*` skill set and predates this step.

---

## Native tools token-reduction plan

Reduce model input without making reads, exact edits, or debugging less reliable. Implement and measure one phase at a time. Phase 1 is approved for implementation as a default-off experiment; promoting it to the default depends on the replay below. Later phases are separate changes with separate rollback switches. Do not invoke `pidoc` for this work: even `pidoc --help` previously ran diagnostics and refreshed an index cache.

### Baseline and scope

- The audit estimated startup context at 3,313 tokens from 8,377 rendered system-prompt characters and 4,873 tool-schema characters. `AGENTS.md` accounted for 5,248 characters. `pidx` had the largest schema and was used six times in the sample.
- Across eight sessions, 892 tool results returned 1,390,547 UTF-8 text bytes; `piread` accounted for 70.3%. Mean uncached input was 167,423 tokens per session versus 7.15M total input tokens, with a 97.66% token-weighted cache hit rate. Cache hits reduce billing, not context size.
- Native `piread` compacts to 100 lines / 8,192 B today; the separate gate fallback is 300 lines / 8,192 B. `pibash` targets 40 lines / 2,048 B, but 12 sampled results exceeded at least one limit. Late notices and multiple text blocks can overrun a native body target. Images are attachments, not text.
- The README's −94.3% result is historical. The checked-in 23-case fixture shows 272,872 → 28,453 B (−89.57%) for a different workload. Neither number is a fresh result for this plan. Adding daemons is out of scope.

### Phase 1 — Trial a smaller broad-read profile

**Scope and dependencies.** Only native `piread` text calls without `hits` or an explicit `limit` use the trial, including offset-only continuations. The same call remains on its current path when the flag is off. Keep focused `hits`, explicit larger windows, images, built-in `read`, and `pibash` unchanged. Do not change startup guidance or compaction in this comparison. Land and verify coverage handling together with the wire change before opting in.

**Components.**

- In `extensions/piread/index.ts`, normalize arguments before selecting the profile. Carry the selection through daemon and one-shot dispatch. In `rust-tools/piread/src/{cli,main,serve,envelope}.rs`, add the opt-in request and response metadata without changing default result envelopes. Define the bounds in `scripts/gen-bounds.mjs` and regenerate the derived files rather than editing them by hand.
- In `rust-tools/piread/src/pipeline.rs`, retain a contiguous prefix of complete lines. The native result, including its footer, must fit both 40 lines and 2,048 UTF-8 bytes. Return the absolute offset of the first unread line. If the first line itself cannot fit, point to that same line with an explicit targeted-window remedy, not another offset-only call that would stall. Keep `compress.rs` and `locate.rs` behavior unchanged for other profiles.
- Carry absolute spans of complete, faithful source lines and EOF/continuation state in the envelope. In `extensions/permission-gate/index.ts`, use the same validated interpretation in live read bookkeeping and resume hydration; share it via `rules/read-coverage.ts`. The live path can use pre-compaction `truncation.outputLines`, and the current non-fused resume path infers spans from text. Neither is authoritative for trial results. Do not certify omitted or partial lines, lossy lines, or footer text; certify the whole file only when all source lines through EOF were visible. Preserve freshness checks and exact edit validation. Continuations and Anchor Guard's targeted corrective reads must pass when they address genuinely unread regions; don't relax duplicate-read or locate-first policy generally.

**Tests and acceptance.** Add Rust and `tests/parity/piread-*` coverage for both transports, defaults, exact limits, multibyte text, long lines, EOF, and repeated continuations. Add coverage and gate regressions in `tests/unit/read-coverage.test.mjs` and `tests/gate/anchor-validation.test.mjs`: a fully visible anchor works; an omitted or partial anchor must be read; the prescribed read unblocks the edit; resume neither invents visibility nor revives stale coverage. Check parity for focused reads, images, and explicit windows. Count later gate notice overruns separately from this phase's native budget. Apply the paired replay and promotion criteria below.

**Rollback.** Turn the profile off. Keep safe interpretation of trial metadata in sessions already recorded with it.

**Outcome (2026-12-02).** [Independent matched replay completed](#phase-1-broad-read-trial-2026-12-02): all tasks passed, but the promotion criteria were not met. Keep the switch off by default. This satisfies the measurement dependency for Phase 2, not its implementation approval.

### Phase 2 — Enforce one final text budget per result

**Dependency.** Measure Phase 1 independently before changing final cap enforcement. Reuse the visible-span contract so the cap and read ledger agree.

**Components.** In `extensions/permission-gate/{index.ts,config.json,rules/bash-cap.ts}`, put notice admission and the final budget check after all model-visible result shaping. Count UTF-8 bytes and lines over the result as a whole, including text blocks, separators, and notices. Profiles may have different ceilings, but never grant a separate allowance to each block. Verify how Pi projects `structuredContent`; prevent model-visible duplication or bypass without changing non-model consumers unnecessarily. Keep image attachments unchanged and cap any accompanying text.

Rust still decides which lines survive: `rust-tools/piread/src/{pipeline,compress,locate}.rs` for read spans and `rust-tools/superbash/src/{accumulator,compress}.rs` for diagnostic windows. Pass the required metadata through `extensions/{piread,superbash}/index.ts`. Native compression should prevent a second selection pass, not bypass the final check. Reserve space for continuation, spill, and denial remedies; drop optional cadence and economy notices first. If a fallback trims a read, reconcile visibility before certifying coverage. Keep private spill behavior and a usable fallback when writing a spill fails.

**Tests and acceptance.** Test actual hook order and model projection, including native and fallback results, nonzero exits, multiple text blocks, image plus text, oversized UTF-8 lines, late notices, and spill failure. Require zero final text overruns in scoped cases, retained fixture diagnostics, usable remedies, and no false coverage or edit regressions.

**Rollback.** Restore the prior result handlers without changing the Phase 1 profile switch.

**Status (implementation).** Behind `PI_FINAL_TOOL_BUDGET=1`; measured on 2026-12-04, so the default stays off (see Outcome). The gate now bounds the whole result before bookkeeping, queues late notices for a final admission pass, drops optional cadence and economy notices first, and publishes `details.finalRead` (live and resume) that certifies only faithful, complete source lines. Native `piread` reserves the continuation and marker inside that budget, and `pibash` reserves its exit footer before selecting diagnostic windows. `tests/gate/final-tool-budget.test.mjs` drives the real hook chain and provider projection (native/fallback, failures, notices, images, oversized lines, spill failure, live and resumed coverage).

**Outcome (2026-12-04).** [Independent matched replay completed](#phase-2-whole-result-budget-trial-2026-12-04): the trial arm had zero overruns on every fixture and task (control: three) with no attributable wrong edit, false certification or stranded continuation, and p90 added reads was +1, but the median paired total input rose 8.3% (p90 +63.8%). The promotion rule is not met; keep the switch off by default and report the gap. Two defects found on the way are fixed regardless of the switch: legacy resume hydration now honors `compaction.omissions` (it had certified compacted reads as complete after resume), and a capped `hits` result points back at the pattern instead of a sequential offset. A six-pair rerun of discovery and resume-edit with reworded prompts (24 tasks, all passed) confirms the gap per task: resume-edit +26.1% median paired total input with a third more read calls, discovery flat at −0.8%. The verdict stands.

### Phase 3 — Slim the startup prefix and make `pidx` opt-in

**Dependency.** Measure the rendered prompt and active schemas before editing. Verify Pi's tool activation API and provider-visible schema behavior.

**Components.** Make surgical edits to `AGENTS.md` and `rules/call-economy.md`: keep always-on safeguards in startup context, move decision-specific detail behind existing references, and remove duplicate guidance. In `extensions/pidx/index.ts`, make the schema inactive by default and provide explicit session opt-in and opt-out, for example via a command. Use `settings.json` only if a persistent preference is needed. Do not change index execution or access checks; enabling the schema must not scan logs or refresh caches.

**Tests and acceptance.** Check rendered prompts and provider-visible schemas at startup, during activation and deactivation, and after resume. Require measurable startup savings, no default `pidx` schema, and a working audit path once enabled. Exercise policy scenarios to verify that moving text did not weaken safeguards.

**Rollback.** Restore default tool activation and revert prompt edits independently.

### Phase 4 — Compact at task boundaries

**Dependency.** Verify Pi's retained-suffix semantics and the gate's live and resumed coverage handling. Start with a manual `/compact` pilot; add a `session_before_compact` hook only if the pilot justifies it.

**Components.** Document the workflow in `rules/call-economy.md`; leave automatic compaction disabled in `settings.json` during the pilot. Offer compaction after a completed phase when enough work remains to repay the summary request, not during an unresolved tool sequence or before a final reply. Preserve decisions and constraints, file paths and relevant regions, tests run and their outcomes, and unresolved work with its next action. Keep references to evidence, not old tool transcripts. In `extensions/permission-gate/index.ts`, check live `session_compact` clearing and resume hydration against the actual retained suffix. A summary is never evidence that an exact anchor was read.

**Tests and acceptance.** Resume matched tasks after compaction, including an edit that must re-read its anchor. Require every handoff fact, no false coverage, no task failures attributable to compaction, and lower net input including the summarization request.

**Rollback.** Disable the workflow or hook; leave session history intact.

### Matched-task replay

1. Keep `tests/tools/bench/model-visible-baseline.mjs` and `tests/fixtures/bench/model-visible-baseline.json` as deterministic output and retention checks. For phase comparisons, use the same cases and model-visible projection for both arms; don't compare unmatched historical percentages.
2. Run separate adaptive paired tasks from identical snapshots with the same task prompts, model, settings, permissions, and cache policy. Toggle one phase at a time. Counterbalance order, repeat noisy pairs, and report cache state and run failures. Use selected `sessions/` logs to design cases, not as a substitute for replay.
3. Include broad discovery, continuation-heavy files, dense and sparse `hits`, explicit larger debugging windows, multi-anchor edits, and resume. For Phase 4 include a distinct next task after the boundary. Let the model choose follow-up calls: a fixed transcript cannot measure extra paging or changed edit behavior.
4. Record final model-visible UTF-8 result bytes by tool and task; follow-up reads, retries, and gate blocks by cause; uncached `input` and total `input + cacheRead + cacheWrite` from `scripts/session-cost.mjs`; peak context; exact diff and anchor correctness; and task success against fixed checks. Report paired deltas, median and tail behavior. Where possible, distinguish intentional continuation from recovery reads.
5. Publish matched results in `docs/native-tools.md` and `docs/native-tools-performance.md` and update `scripts/bench-charts.mjs` where relevant. Keep historical figures explicitly tied to their original workloads.

#### Smaller-cap promotion or revert criteria

Keep the smaller cap only if broad-read result bytes fall at least 25%, median total input falls at least 10% on broad-read tasks, median uncached input does not rise, and the p90 of paired added follow-up reads is at most one. Require no attributable task failures, wrong edits, false read certifications, or stranded continuations. Revert on a correctness regression or if added paging erases input savings. If measured changes are noisy or coverage is incomplete, leave the trial off by default and report what remains unverified.

---

## Phase 1 adaptive replay setup

This is offline setup for the [matched-task replay](#matched-task-replay), not a measurement or a Phase 2 implementation. The broad-read experiment stays default-off.

### Offline assets

- `tests/tools/bench/phase1-replay-plan.mjs` exports six synthetic task snapshots, prompts, exact reply/file checks, and a counterbalanced 24-task schedule for `openai-codex/gpt-6-luna`. Each scenario appears in two pairs with opposite arm orders. The resume task has two prompts in one session and checks the unchanged files and reply at the first checkpoint.
- `node --test tests/tools/bench/phase1-replay-{plan,runner}.test.mjs` checks the schedule, outcome checks, JSONL framing, arm environments, and metric collection. Running the manifest directly emits JSON and does not start Pi or call a provider. Do not hand this JSON to the model: it contains expected answers.
- Run `node tests/tools/bench/phase1-replay.mjs --preflight` to verify actual Pi startup, selected Luna model, and active tools in both arms. It sends only an RPC state query. Run the same script with `--smoke` to exercise persisted resume, the two read profiles, the gate block on the omitted anchor, and the successful targeted remedy with a scripted local provider. Neither mode calls a remote model. Artifact paths are printed at startup.
- The existing deterministic baseline failed on setup with Phase 1 disabled: `edit multi line` and `edit failure: not found` each grew from 139 to 146 bytes. Keep the checked-in fixture and report this separately; neither case measures adaptive broad reads.

### Before starting paid tasks

1. The runner resets one scratch workspace to the identical fixture bytes at the same path for each arm and isolates session files from the fixture. It disables extension discovery and exposes only native `piread` and `piedit`, restricted to the fixture by a replay-only guard. It explicitly loads Permission Gate and pins Anchor Guard and its region check to `error` in both arms because the local defaults are off. Never expose expected answers to the model or invoke `pidoc`.
2. Only `PI_READ_BROAD_TRIAL` differs between the arm environments. Run both offline preflights above before using `--run`. Record the current worktree revision and diff alongside the run artifacts; the runner records binary hashes. `--run` starts a fresh paid batch; do not rerun it after an interruption without checking the existing `runs.ndjson` receipt and obtaining approval for any remaining runs.
3. Run the scheduled pairs. Count every started task against the cap of 24, including failures or retries; the planned restart and second prompt are part of the same resume task. Let the model choose follow-up calls. Log errors, reply/file checks, and actual broad/hits/window exposure rather than assuming a task used the intended profile. If a retry takes a planned slot, report the lost pair instead of silently expanding the budget.
4. Use final model-projected tool text from the actual hook chain for UTF-8 byte and line counts, and session usage for uncached and total input; record peak context, cache state, exact outcomes, follow-up reads, retries, and gate blocks by cause. Separate intentional continuations from reads to recover missing information. Preserve chronological, append-only run records. If a fixture does not exercise its intended path or data are missing/noisy, report the gap instead of treating it as equivalent evidence.

The runner records raw Pi event logs, persisted sessions, structured task outcomes and usage, and `scripts/session-cost.mjs` reports. Classify ambiguous follow-ups and aggregate paired deltas from those artifacts after the live run. Apply the plan's promotion thresholds only to completed paired results. Do not combine this comparison with final cap enforcement.
