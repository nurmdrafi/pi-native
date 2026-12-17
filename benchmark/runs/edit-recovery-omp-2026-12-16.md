# Pi Native vs Oh My Pi: stale-edit recovery

Four synthetic scenarios, 60 measured trials each per toolchain. Both arms passed
240/240 byte oracles on the same macOS 27.2.1 arm64 host. Five warmups per scenario
were excluded. Pi Native used checkout `9962dae` with its locally installed Rust
binaries and Node 26.15.0. Oh My Pi used its installed release `omp/19.7.0` in
hashline mode (binary SHA-256
`f392147ef836de1982375d83b3449bf394fcadef0f5b849c008e660e17aea6ab`).
The release version is measured; it is not assumed identical to the source revision
linked from the earlier preflight.

| Scenario | Calls, both | Returned text, Pi Native / Oh My Pi (bytes) | Pi Native p50 / p95 (ms) | Oh My Pi p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Exact control | 2 | 120 / 269 | 0.368 / 0.589 | 0.369 / 0.619 |
| Stale target value | 4 | 403 / 639 | 0.371 / 0.635 | 0.599 / 0.732 |
| Stale target value after an inserted line | 4 | 427 / 714 | 0.277 / 0.393 | 0.555 / 0.643 |
| Stale target value with UTF-8 and CRLF | 4 | 449 / 725 | 0.258 / 0.306 | 0.560 / 0.655 |

Pi Native returned 37–40% less text on stale scenarios, without changing the
number of calls. A repeat using the checked-in Oh My Pi runner reproduced all
returned byte counts, with p50 timings of 0.535, 0.604, 0.577 and 0.572 ms,
respectively. Treat these sub-millisecond timings as local serial samples, not
general tool or agent speed rankings.

## Reproduce

From the repo root, with the native tools ready and the installed Oh My Pi
release binary at an absolute path:

```sh
node benchmark/edit-recovery/competitor-native.mjs 60
benchmark/edit-recovery/competitor-omp.sh /absolute/path/to/omp 60
```

Both adapters call the actual registered implementations and run the same
[byte oracles](../edit-recovery/competitor-fixtures.mjs). Each attempted stale
edit must leave every byte untouched before a fresh read and successful retry.
Oh My Pi uses the observed hashline snapshot tag and row from the same SDK
session, not tags computed by the test. The macOS runner disables networking
and uses a fresh home and fixture directory, with no account state. No inference
or provider calls are made. Pi Native calls its own registered wrappers; neither
runner measures outer conversation orchestration, approval interaction, billed
tokens, or provider costs. Timings exclude setup and include the intervening
fixture write and intermediate byte check. Byte counts are returned tool text,
not JSON envelopes, hidden prompt metadata, or billable tokens.

The original scenarios intentionally change the target value. The follow-up
below tests changes around an untouched target separately.

## Follow-up: untouched target, changed surroundings

The two additional cases allow, but do not require, immediate success against a
changed file. The same final byte oracle must pass either way, and a rejection
must leave the intervening file exactly as written. Both tools recovered in two
calls in all 120 additional trials, without rereading. The full six-case rerun
passed 360/360 per toolchain.

| Intervening change | Direct successes, each | Returned text, Pi Native / Oh My Pi (bytes) | Pi Native p50 / p95 (ms) | Oh My Pi p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Inserted a line before the untouched target | 60/60 | 146 / 450 | 0.158 / 0.268 | 0.312 / 0.330 |
| Changed adjacent text in a UTF-8 CRLF file | 60/60 | 160 / 441 | 0.158 / 0.177 | 0.316 / 0.540 |

The earlier table is preserved as the original run. Returned text can vary
with the length of the temporary path included in tool responses; the follow-up
used the default macOS temporary directory for Pi Native. The next follow-up separately exercises an intervening duplicate.

## Follow-up: a concurrent edit inserts an identical target

Two fixtures insert a competing exact match before or after the original. The
neighboring lines uniquely identify the original in both files. The oracle
separates a correct edit from an unchanged refusal and from any wrong-byte
outcome. An unchanged refusal is safe, but does not complete the edit.

| Edit anchor | Correct without reread | Safe refusal | Wrong-byte outcome | Median returned bytes, before / after |
| --- | ---: | ---: | ---: | ---: |
| Pi Native: target line only | 0/120 | 120/120 | 0/120 | 383 / 399 |
| Oh My Pi: observed snapshot tag and row | 120/120 | 0/120 | 0/120 | 495 / 497 |
| Pi Native: target plus one observed line on each side | 120/120 | 0/120 | 0/120 | 176 / 192 |

Each attempt used two calls. Oh My Pi had the better default outcome for these
duplicates: it found the right copy without a new read. Pi Native matched the
outcome by reusing neighboring text from its original read, with 61–64% less
returned text than Oh My Pi. The contextual anchor costs more input characters
than a one-line literal; input and billed tokens are not measured here.
This is a targeted option for known repetitive lines, not a reason to widen
every edit. If the neighboring context is also changed or repeated, the evidence
here does not justify selecting a match automatically.

Reproduce the contextual arm without modifying the installed harness:

```sh
PI_BENCH_CONTEXT=1 node benchmark/edit-recovery/competitor-native.mjs 60
```

### Compact duplicate refusal

A separate Pi Native before/after run compared the installed binary with a
fresh offline release build. With a target-only anchor, all 120 trials in each
arm safely refused and left the file unchanged. Returned text fell from
383 → 346 bytes (insertion before) and 399 → 362 bytes (insertion after), saving
37 bytes per refusal. Match lines, the unchanged-file guarantee, and the
context-preserving retry remain present; the recovery wording no longer
requires rereading lines already observed. Permission checks, edit matching, and
fallback behavior did not change. No repeatable latency gain is claimed. The
candidate passed 57 Rust tests and 62 wrapper and permission parity checks.

## Installed-tool rerun

Eight fixtures × 60 measured trials per arm (480 each), with synthetic files
and no model calls. Neither tool changed the wrong bytes. In ambiguous cases a
safe refusal counts as safety, not as a completed edit.

| Fixture | Pi Native returned bytes | Oh My Pi returned bytes |
| --- | ---: | ---: |
| exact | 146 | 269 |
| stale-target | 455 | 639 |
| stale-after-shift | 479 | 714 |
| stale-utf8-crlf | 501 | 725 |
| unchanged-target-after-insertion | 146 | 450 |
| unchanged-target-nearby-change | 160 | 441 |
| duplicate-inserted-before-target | 346 | 495 |
| duplicate-inserted-after-target | 362 | 497 |

Oh My Pi completed 120/120 duplicate edits with its default snapshot anchor.
Pi Native safely refused 120/120 with a one-line target, then completed
120/120 in the contextual-anchor arm (176 / 192 median returned bytes).
The stale-value fixtures returned 29–33% less text in Pi Native on this run.
These are local tool-output bytes, not billed tokens or overall harness quality.
