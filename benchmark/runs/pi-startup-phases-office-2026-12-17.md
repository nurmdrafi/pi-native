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
