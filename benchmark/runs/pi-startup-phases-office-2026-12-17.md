# Startup phases on the office Mac · 2026-12-17

Pi 1.10.0, Node 24.23.0, arm64 macOS. Native read/edit/bash and the permission gate were active in every trial. Each row has 15 measured runs per arm, rotating order, following three warmups. Runs used a blank home and scripted local response inside a network-denied scratch sandbox. Gate module-load time excludes compilation of the small timing wrapper; first-request time includes all startup work.

## TypeScript transform cache

Node's compile cache was reused in both arms. The runner verified that Jiti's scratch cache populated in both conditions; one condition reused its backing temporary directory across runs.

| Time, milliseconds | Fresh transform cache p50 / p95 | Reused transform cache p50 / p95 |
| --- | ---: | ---: |
| First scripted request | 693.2 / 820.9 | 319.2 / 426.7 |
| Gate module load | 244.0 / 279.3 | 12.4 / 18.1 |
| Register gate handlers and commands | 1.15 / 1.74 | 1.11 / 1.64 |

Reuse cut the first-request median by 374.0 ms (54%). This is a cold-cache versus warm-cache result, not a new runtime speedup or a measurement of the normal launcher. Check whether normal launches already reuse the cache before changing how Pi starts. See [the cache A/B samples](pi-startup-transform-cache-office-2026-12-17.json).

## Rejected experiment: defer the gate status UI

Loading the read-only status screen on demand did not show a repeatable gain. First-request p50 was 748.6 → 764.8 ms with fresh Node compile cache, and 615.4 → 620.6 ms with reused Node compile cache. Gate module load was essentially unchanged. The runtime patch was reverted. See [the status UI A/B samples](pi-startup-gate-status-office-2026-12-17.json). These runs used fresh per-trial temporary directories and are not pooled with the cache comparison.

## Follow-up: installed Office Mac launcher

The shell resolves Pi to the installed Node 24.3.0 CLI, which is also the
target of the local tmux wrapper. This CLI reports Pi 1.10.0. The normal
temporary directory already contained Jiti cache entries for the gate and
native tools. A scripted launch using a copy of just those eleven entries
reported 15 hits / 12 misses versus 4 hits / 23 misses with an empty scratch
cache. The gate entry itself was a hit with the copied cache and a miss
without it. The live cache was not edited. This demonstrates valid cache
reuse for the installed CLI, not a timing result for a full interactive launch.

With Jiti warm on both sides, a separate A/B using the installed CLI compared
Node's compile cache unset versus reused, 15 alternating launches per arm:

| Time, milliseconds | Node cache unset p50 / p95 | Node cache reused p50 / p95 |
| --- | ---: | ---: |
| First scripted request | 277.4 / 351.5 | 279.0 / 372.4 |
| Gate module load | 9.73 / 13.86 | 9.70 / 10.73 |
| Register gate handlers and commands | 1.03 / 1.47 | 1.02 / 1.25 |

The additional cache did not improve first-request time in this fixture.
Leave both launcher defaults and gate behavior unchanged. See
[the installed CLI Node-cache A/B samples](pi-startup-node-cache-office-2026-12-17.json).

## Warm loadout attribution

Installed Pi 1.10.0 and Node 24.3.0, macOS arm64. Each arm used 15
measured launches and three warmups, rotating order, a shared Jiti cache,
and no Node compile cache. Blank scratch homes, no sessions, network
denied, scripted local first response, no executed tool calls. The runner
asserted the exact expected active tool list in each arm and verified the
pidx command was registered only in the last arm while the tool was inactive.

| Loadout | First request p50 / p95 (ms) |
| --- | ---: |
| Host only | 188.6 / 213.3 |
| Four built-in tools | 188.1 / 351.7 |
| Four native tools | 193.6 / 208.8 |
| Four native tools + gate | 273.3 / 432.5 |
| Four native tools + gate + dormant pidx | 273.3 / 303.7 |

For the gate arm, the timed module import was 9.48 ms p50 and the
synchronous factory was 1.01 ms. The 79.7 ms difference between native
arms with and without the gate is an end-to-end median difference,
not gate handler self-time. Loader and lifecycle work outside the timed
factory, plus run-to-run variation, are not yet attributed. There is no
measurable median benefit here from removing dormant pidx, and the p95
difference is not evidence that adding pidx speeds startup. No runtime
change was made. The next useful measurement is the range between gate
registration and the first request, not another cache toggle.

See the [raw samples](pi-startup-warm-loadout-office-2026-12-17.json).
