# Office Mac Pi-native performance triage

Dev at `86c6a4b`, Pi 1.10.0, Node 24.23.0, arm64 macOS.
Fast Anything MCP reported worker 3.1.0. Quick, no-infer replay
`mxvfpyez-bc5c14a628` measured `benchmark/first-request-context.mjs`.
The suggested `lazyCommands` change had 0% sampled self time. No port or
runtime default change is justified by that sample. The copied Superbash
scan could not spawn the ignored binary, so its profile is unavailable.

## Startup

The existing offline cache fixture measured cold versus reused transform
directories with 12 interleaved trials per arm. First request p50 / p95 was
581.7 / 810.3 ms cold and 257.6 / 449.1 ms reused. CPU to request was
840.7 / 1067.3 ms and 338.0 / 417.4 ms respectively. RPC prewarming added
work, with 963.5 ms median including warmup. These conditions describe
transform directories, not a cold operating-system cache.

The matched normal-versus-explicit settings experiment in
[the raw receipt](pi-native-cache-ab-2026-12-20.json) used the same CLI,
profile, local scripted response and network-denying sandbox. Each arm had
one warmup and 12 interleaved measured launches. Values below are p50 / p95.

| Arm | First request ms | Exit ms | CPU to request ms | Peak RSS MiB |
| --- | ---: | ---: | ---: | ---: |
| Normal | 256.88 / 269.51 | 263.25 / 276.28 | 335.52 / 349.88 | 132.4 / 133.3 |
| Explicit Jiti cache flags | 258.84 / 371.80 | 264.59 / 378.26 | 341.25 / 366.84 | 132.2 / 133.0 |

RSS is the maximum resident set size reported by macOS time, not a sum of
concurrent process RSS. Both arms
verified the same response and active tools. Explicit flags produced no
material gain. Keep natural cache reuse and leave launcher defaults alone.

## Superbash and checks

`benchmark/shell-latency.mjs` compared the installed Superbash bridge with
the built-in on identical commands, checking text parity on every call.
Twenty warm trials per arm gave p50 / p95 ms of 2.51 / 2.80 versus
2.32 / 3.72 for `printf hello`, 2.26 / 2.73 versus 2.24 / 3.78 for
two lines, and 5.67 / 6.38 versus 5.54 / 6.54 for the fixed search.
This fixture does not measure CPU or RSS. No bridge change was selected.

Offline Superbash environment, parity, large-output, daemon-exit and
startup-prefix tests passed. The large-output RSS assertion was skipped by
its existing time-tool availability check. The parity suite passed 63 cases.
Permission handling and runtime code remain unchanged. No live provider
or model benchmark was run.
