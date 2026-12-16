# Browser evidence reference check, 2026-12-16

Real Chrome Headless Shell 145.0.7632.6 via Playwright 1.58.2 on macOS arm64,
Node 24.22.2. Fresh contexts at desktop 1440×900 and mobile 390×844, device
scale 1. A deterministic localhost fixture changes a 20×20 box at (32, 64)
from RGB (0, 0, 0) to (1, 1, 1). The reference, control, and both comparison
arms used the same browser and fixture. The historical script from before
`9d8af26` received only the same Playwright module loader fix so both arms
could launch with this Playwright installation.

| Run | Desktop changed pixels | Mobile changed pixels | Exit |
| --- | ---: | ---: | ---: |
| Current, unchanged control | 0 | 0 | 0 |
| Prior comparator, changed fixture | 0 | 0 | 0 |
| Exact comparator, changed fixture | 400 | 400 | 1 |

The exact comparator reported a maximum channel difference of 1 and the
expected 20×20 bounding box at both viewports. The old comparator's implicit
tolerance ignored the change. This tests detection, not timing, design quality,
or performance against another browser agent. No personal profile or model was
used.

Run [the fixture](../browser-evidence-ab.mjs) from a project with Playwright
and its Chromium runtime installed:

```sh
node /path/to/pi-native/benchmark/browser-evidence-ab.mjs
```

Pass the absolute path to a compatible historical runner in its checkout as
the first argument to include an A/B arm. Keep browser build, fixture,
viewport and device scale fixed when comparing.
