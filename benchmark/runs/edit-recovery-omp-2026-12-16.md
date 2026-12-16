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

These stale scenarios intentionally change the target value. They do not show
how Oh My Pi or Pi Native handles an unrelated insertion that leaves the target
unchanged, and do not measure the benefit of accepting a safely rebased edit
without a reread. Add that as a separate scenario before making a broader claim.
