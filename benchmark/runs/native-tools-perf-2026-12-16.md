# Native tool performance pass — 2026-12-16

Mac mini, macOS arm64, local release binaries, deterministic generated files only. Times below are wall-clock medians for specific fixtures, not end-to-end session speed or billed token estimates. No installed binary was replaced.

## Paired changes

| Tool and fixture | Before | After | Verification |
| --- | ---: | ---: | --- |
| piread, dense literal hits in 11.6 MB (200,000 ASCII records) | 11.181 ms | 4.462 ms | 45 paired samples per build, warm daemon; complete serialized envelopes identical. |
| piread, absent literal in the same corpus | 5.193 ms | 1.998 ms | Same run budget and output parity; malformed UTF-8 and Bengali fixtures also checked. |
| piwrite, repeating 4 KiB daemon writes | 22.617 µs | 21.736 µs | Median of five interleaved epochs of 20,000 writes per build; equivalent envelopes and file bytes. |
| outline, missing name across 16,000 synthetic definitions | 148.511 ms | 3.205 ms | 24 interleaved one-shot runs per build; stdout, stderr, and exit status identical. |
| docheck, 100 identical valid shell fences | 89.89 ms | 4.07 ms | Nine measured one-shot runs per build after three warmups; human and JSON outputs verified byte-for-byte. |

Controls: piwrite's 32 MiB one-shot peak RSS was 2,944 KiB on both builds; median latency was 6.75 versus 6.88 ms. Outline's large successful lookup was 2.647 versus 2.681 ms and full index 3.057 versus 3.118 ms. Docheck's 100 unique fences were 89.82 versus 90.01 ms; prose and malformed fences received no useful speedup. The docheck cache holds at most 256 successful checks and 64 KiB of syntax text per invocation. Failing snippets are still checked and attributed to each file.

## Remaining tools and controls

- **piedit:** 480 KB synthetic corpus, warm daemon exact edit p50 1.020 ms; stale rejection 0.507 ms. No additional speed change landed in this pass.
- **pibash:** a shell reading a static 10 MiB single-line ASCII fixture had p50 3.001 ms; the native daemon returned the result in 18.947 ms, including capture and the structured response. This fixture produced approximately 1.05 MB on the wire but 2,014 bytes of visible model text. Those quantities are not interchangeable. No output was removed to improve this measurement.
- **pidx:** forty seeded synthetic transcripts (32 MiB, 39,463 lines), ten measured samples after five warmups: cold p50 30.9 ms; unchanged warm p50 2.1 ms. The warm runs reused all 40 extracts. This compares two cache states of the same build, not a speedup from a new code change.

## Regression checks

`cargo test --workspace --release --offline --locked`: 413 passed, 0 failed, 1 ignored, across all seven workspace tools. The focused release tests and existing wrapper checks also passed for piread and piwrite. All observed output parity claims above are for the recorded synthetic fixtures and tests, not universal runtime guarantees.

## Bounded-page suffix scan

A follow-up starts from `67d92cb`. For an explicit limit, the native parser
still streams to EOF for exact continuation counts, byte totals and binary
sniffing, but counts newlines in buffered chunks after the page instead of
copying each omitted line. Rendering, permissions and public tool arguments
are unchanged.

| Synthetic fixture | Paired trials | Before p50 / p95 | After p50 / p95 |
| --- | ---: | ---: | ---: |
| 11.6 MB, 200,000 × 58-byte LF records; first 30 lines | 55 | 1.812 / 2.594 ms | 0.474 / 0.749 ms |
| Same file, offset 100,000 and limit 30 | 55 | 1.805 / 1.843 ms | 1.098 / 1.364 ms |
| Same file, unlimited control | 45 | 2.071 / 2.455 ms | 1.979 / 2.060 ms |
| Two short lines selected, followed by one 32 MiB unterminated line | 35 | 6.369 / 9.131 ms | 1.718 / 3.031 ms |

On macOS arm64, each arm used a separate warm release `piread --serve`
process built with `cargo build --offline --locked --release -p piread`.
Five warm-ups, alternating order, with elapsed time from writing the NDJSON
request to reading the reply. Nearest-rank p95; replies compared byte for
byte (including continuation text and metadata). The 32 MiB suffix also
reduced peak one-shot RSS under `/usr/bin/time -l` from 37,781,504 to
2,113,536 bytes; this is specific to a giant **unselected** line. A small
malformed UTF-8/NUL fixture matched exactly and had unchanged timings.
The unlimited path is unchanged; its figures are a control, not a speed
claim. All 103 native reader tests and 160 built-in parity checks passed
against the fresh binary. No installed binary was changed.

## Deep-offset prefix scan

Follow-up from `4f38a98`: count skipped LF-delimited segments in input
chunks rather than copying each skipped line. Scan through the selected
boundary exactly, retain the leading NUL sniff and raw byte count, and
produce identical continuation notices or offset errors. Same fixture and
paired daemon method as the suffix run above.

| Synthetic fixture | Pairs | Before p50 / p95 | After p50 / p95 |
| --- | ---: | ---: | ---: |
| 11.6 MB, offset 1, limit 30 (control) | 60 | 0.576 / 1.139 ms | 0.568 / 1.267 ms |
| Same file, offset 100,000, limit 30 | 60 | 1.213 / 1.414 ms | 0.530 / 0.727 ms |
| Same file, offset 195,000, limit 30 | 60 | 1.831 / 2.098 ms | 0.510 / 0.759 ms |
| Same file, offset 195,000, no explicit limit | 50 | 1.912 / 2.103 ms | 0.584 / 0.847 ms |
| Same file, offset 250,000 (past EOF) | 40 | 2.100 / 2.349 ms | 0.642 / 0.814 ms |
| Skip one 32 MiB line, then read two short lines | 35 | 6.464 / 9.363 ms | 2.043 / 3.672 ms |

All paired NDJSON replies, including error envelopes, matched byte for
byte. One-shot peak RSS for the large skipped **prefix** went from
37,797,888 to 2,113,536 bytes (macOS `/usr/bin/time -l`); this does not
refer to a giant line in the selected window. All 104 native reader tests
and 160 built-in parity checks passed.

### Reproduce the bounded-read timings

With two explicit, trusted, compatible local `piread` binaries already
built, run from the repository:

```sh
node benchmark/piread-window-ab.mjs /absolute/before/piread /absolute/after/piread 60
```

For an A/A control, pass the same absolute path twice. The script creates
the synthetic input files in a disposable directory, uses one persistent
daemon per binary, enables the same compaction profile on both, and repeats
the same paths and requests in AB/BA order. It measures from before writing
one request to receiving its complete NDJSON reply. The JSON output reports
p50 milliseconds, input bytes and median reply bytes (including the echoed
ID and newline), not model text or billed tokens. Five warm-up pairs per
fixture are checked but not timed in the report. It checks raw replies
before printing any sample summary: even semantically identical JSON with
a whitespace difference fails.

On the Mac, a 60-pair run of `67d92cb` vs `ffa4c22` reproduced both
optimizations: first page 1.810→0.490 ms, deep page 1.805→0.477 ms,
giant skipped prefix 6.457→1.727 ms, and giant skipped suffix
7.411→1.727 ms. Tiny malformed text was 0.022 ms on both arms. All eight
cases had exact matching replies. No build or install is performed by the
runner itself; the verifier used separate offline release builds.

## Shell recovery-file completeness

The macOS daemon intermittently lost the end of a synthetic 10 MiB output
after the shell exited. Its final drain consumed pipe chunks without releasing
the shared backpressure count, unlike its normal loop. A waiting reader
could therefore remain throttled until the existing 30 ms grace expired.
The fix accounts for each chunk before publishing it, and releases that
accounting whenever either stream is drained. The 30 ms timeout, detached
child handling, and output formats are unchanged.

Generated input: `(b"x" * 39 + b"\n") * 262144`. Two isolated release
`pibash --serve` daemons ran `/bin/cat lines`, alternating which went
first for 250 pairs. Each result had exit code zero. The baseline completed
242 of 250 full recovery files; eight were 16–64 KiB short. The corrected
build completed 250 of 250, each byte-identical to the input. This is a
correctness result for this local workload, not a claim about timing or all
detached-process cases. 155 native tests passed (one pre-existing ignore)
and all 61 registered shell parity checks passed. No installed binary was
changed.

## Shell daemon response buffer

The daemon now writes the request ID and reply fields into one JSON
buffer instead of serializing the reply separately and copying it into
the final line. This changes neither model-visible output nor permissions.

On macOS, 20 alternating before/after pairs at each input size matched
exactly after normalizing request timing and temporary recovery paths.
Structured output matched the original fixture and saved output matched
byte for byte. For the 896 KiB fixture, median peak RSS fell from
5,914,624 to 4,947,968 bytes (16.3%); wall time stayed about 5.58 ms.
The small fixture held at 2,392,064 bytes peak RSS. Wall time includes
daemon startup and is not a long-lived session throughput measurement.
All 155 active native tests passed; one existing test was ignored.

```sh
node benchmark/pibash-buffer-ab.cjs /path/to/before /path/to/after 20
```

The comparison uses a disposable directory, a fixed local fixture and no
model calls. No installed binary was changed by this phase.

## Installed tools and paired replay rerun

Apple arm64 macOS, Node 26.15.0. The installed reader and shell recovery
fixes were in use; the new shell serialization change was not installed.
Five measured runs per arm after one warmup compared each standalone
Rust binary to a fresh Node process invoking Pi's real built-in tool.
Median peak process RSS in KiB:

| Fixture | Native tool | Pi built-in process |
| --- | ---: | ---: |
| 150,000-line windowed read | 2,352 | 102,400 |
| 50,000-line shell capture | 3,216 | 90,640 |
| 100 MB write | 2,944 | 414,800 |

These are process-boundary and workload results, not total memory used
by an already-running Pi harness. In particular, the writer and its
comparison receive their identical fixture through different interfaces.

A separate fixed-response CLI replay against Claude Code passed all
9/9 attempts on both arms, with three calls each. Median model-facing
tool text (Pi / Claude): pagination 654 / 809 bytes, string search
675 / 830, and bounded read 691 / 731. The reduction was 5.5–19.2%.
This was scripted, not live billed token usage or model quality.
There is no new Codex or Antigravity result in this run.

## Writer transport errors

On macOS, a directory inherited as stdin reproduced a real read error.
The old daemon returned status zero with no JSON; the fixed daemon sends
a concise input-error envelope and returns status one. Fault injection
covers both header and body reads. Clean EOF, short-body EOF, write-error
draining, and the existing partial-write semantics are unchanged. The
one-shot path now also retries an interrupted read using the same helper.

Two warm-up and 12 measured alternating pairs of 1,200 valid 4 KiB
frames per arm compared exact raw response bytes and the written binary
fixture. All matched; this phase is a correctness change, not a claimed
speedup. No installed writer binary was changed.

## Cold index timestamp parsing

Native `pidx` no longer builds temporary strings for ISO time, fraction
and offset digits. The accepted timestamp shapes and extracted
millisecond values stay the same; existing caches need no migration.

Two offline release builds (baseline `a2e19d0` and the candidate) each
ran the actual `pidx --force --sessions-dir … --state …` CLI against the
same 16 generated files of 9,000 events, with disposable state files.
Each timestamp has a five-digit fraction and rotates through UTC,
`+06:00` and `-0230`; the mixed corpus adds synthetic read calls to
one of every three rows. On macOS arm64: 15 measured AB/BA pairs after
three warmups. Complete stdout SHA-256 and extracted row counts matched
on every run.

| Cold input | Extracted stdout bytes | Baseline p50 | New p50 |
| --- | ---: | ---: | ---: |
| 144,000 short user events | 2,019,888 | 30.531 ms | 26.454 ms |
| 144,000 mixed user/read-call events | 15,929,776 | 119.884 ms | 108.104 ms |

All 13 native pidx tests passed, including a new precision and timezone
regression. This measures only cold local extraction; it says nothing
about cache-hit runs or provider usage. No real sessions were read and
no installed binary was replaced.

### Borrow tool arguments during cold extraction

On macOS arm64, 13 alternating measured pairs (three warmups) of the native
release CLI with `--force` indexed eight synthetic files, each containing
1,200 write calls with 4,080-byte text arguments. Median fell from 18.084 to
17.139 ms; all 1,318,496 stdout bytes matched in every run. All 13 native
tests passed. This is a cold synthetic extraction result only.
