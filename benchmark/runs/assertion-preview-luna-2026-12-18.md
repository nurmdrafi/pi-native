# Node assertion preview

The wrapper's native compressor now prioritizes assertion values and diffs
over Node runner internals. The regression failed before the change. All 161
active Rust unit tests and 63 shell parity checks passed with the release build.
One Rust test remains ignored by the project.

One interleaved Luna low run on `test-repair/t1` and `feature/t3` passed 2/2
for both Pi and Freehand pibash, with zero literal scope flags. Estimated cost
per pass was USD 0.00050307 for Pi and 0.00059950 for Freehand pibash.
Batch `2af4b169-d367-45cd-a6e9-48b5d69475b9` is too small to establish a
general advantage. Both arms used the rebuilt release binary.

The existing installed `bin/pibash` was left unchanged pending approval to
replace the generated binary. The source and release build contain the fix.
