# Failed script diagnostic

An interleaved GPT-6 Luna low run on `bugfix/t4` through `t6` passed
3/3 for Freehand and Freehand pibash, and 2/3 for the Pi wrapper. On `t6`,
the wrapper's generic script preview omitted the middle scale diagnostic.
The wrapper stopped without editing the target.

Failed commands now retain actionable diagnostics in oversized previews.
The regression failed before the change. The Rust suite passed afterward
with one existing ignored test, and the release binary was rebuilt.

Two further interleaved runs on `t6` passed 2/2 for both the Pi wrapper and
Freehand pibash. Estimated USD per success was 0.000361985 and 0.000527,
respectively. This single-task sample cannot establish a general advantage.
Batch `86cd95ae-1952-486f-9d0e-7e56a01eeff8` used the rebuilt release
binary through `PI_BASH_BIN`. The installed `bin/pibash` remains unchanged.
