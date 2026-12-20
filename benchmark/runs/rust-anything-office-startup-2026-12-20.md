# Office Mac Pi startup: port decision

Pi 1.10.0, Node 24.23.0, macOS arm64, checkout `d05012a`. The local
scripted provider verified the first response and active tool list. Each
trial used a fresh temporary home; network access was denied. No tool or
remote model ran. The [receipt](rust-anything-office-startup-2026-12-20.json)
contains 128 measured samples across two separate experiments.

## TypeScript transform cache

Node compile cache was unset, with 12 measured samples per arm and three
warmups. The fresh arm used a new Jiti transform directory for every process;
the warm arm reused that directory.

| Loadout | Fresh p50 / p95 | Warm p50 / p95 |
| --- | ---: | ---: |
| Pi host only | 361.8 / 586.5 ms | 205.5 / 286.1 ms |
| Configured Pi Native extensions | 539.1 / 565.5 ms | 221.2 / 225.9 ms |

Warm reuse lowered the configured loadout's median by 59.0% in this fixture.
Warm and fresh refer to the transform directory, not the operating-system
cache. The measurement ends at the first request to the local stub.

## Node compile cache

With Jiti already warm, 10 measured samples per arm gave 200.9 ms median
for the configured loadout without Node compile caching and 201.0 ms when
requesting cache reuse. The other loadouts were host-only, Superbash, and
Superbash with dormant pidx. None ran a command.

## Rust Anything decision

Rust Anything 5.0.2 profiled dependency-provided `pi --help` in a new local
profile and reported no pi-native source hotspot. Its 359.5 ms profile
duration includes profiling overhead and is not an uninstrumented startup
benchmark. Together with the [100-turn profile](rust-anything-office-profile-2026-12-20.md),
this does not justify a new Rust bridge.

Test how the current launcher reuses the Jiti transform cache across real
local launches. Compare with an identical control, verify the active tool
surface and response, and include a changed-source check before recommending
a new default. Keep cache changes separate from upstream Pi launch time and
from model-heavy benchmark results.

The startup experiment used the existing macOS
[offline startup driver](../cli-replay/startup-isolation.mjs) and its scripted
provider, substituting the current entry points from `settings.json` for the
historical native tool list. The Rust Anything probe used
`rust-anything profile --lang ts --json . -- node node_modules/.bin/pi --help`.
