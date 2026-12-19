# Historical evidence archive

These records describe earlier profiles and workloads. They are retained for
provenance, not current Freehand verification or performance claims.

## Reports and measurements

- [Native tool performance notes](native-tools-performance.md)
- [November harness measurements](../benchmark/runs/harness-results-2026-11-29.md)
- [Main and Freehand comparison](../benchmark/runs/main-v1-vs-freehand-v2.md)
- [Microsoft FreeHand comparison](../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md)
- [Startup report](../benchmark/runs/freehand-pi-startup-2026-12-18.md)
- [Superbash timing](../benchmark/runs/superbash-local-check-2026-12-18.md)
- [Diagnostic recovery](../benchmark/runs/superbash-long-typescript-diagnostics-2026-12-19.md)
- [SymPy repair](../benchmark/runs/sympy-verified-command-macos-2026-12-19.md)
- [All recorded runs](../benchmark/runs/)

## Historical visuals

| Historical diagram | Light | Dark | Narrow screen |
| --- | --- | --- | --- |
| Full native architecture | [Light](assets/diagrams/pi-native-architecture-light.png) | [Dark](assets/diagrams/pi-native-architecture-dark.png) | [Mobile](assets/diagrams/pi-native-architecture-mobile.svg) |
| Shell pipeline with former fallback | [Light](assets/diagrams/superbash-pipeline-light.png) | [Dark](assets/diagrams/superbash-pipeline-dark.png) | [Mobile](assets/diagrams/superbash-pipeline-mobile.svg) |
| Former tool dispatch ladder | [Light](assets/diagrams/tool-dispatch-ladder-light.png) | [Dark](assets/diagrams/tool-dispatch-ladder-dark.png) | [Mobile](assets/diagrams/tool-dispatch-ladder-mobile.svg) |
| Historical pidx pipeline | [Light](assets/diagrams/pidx-pipeline-light.png) | [Dark](assets/diagrams/pidx-pipeline-dark.png) | [Mobile](assets/diagrams/pidx-pipeline-mobile.svg) |

- [Dispatch latency and throughput](assets/benchmarks/bench-speed.svg) · [Mobile](assets/benchmarks/bench-speed-mobile.svg)
- [Resource footprint](assets/benchmarks/bench-footprint.svg) · [Mobile](assets/benchmarks/bench-footprint-mobile.svg)
- [All tool chart](assets/benchmarks/all-tools.svg) · [Mobile](assets/benchmarks/all-tools-mobile.svg)

The historical footprint chart shows about a 75x cold-to-warm ratio (2,100 ms
versus 28 ms) for its startup workload. This is not a claim about current
Superbash startup performance.

The [shell pipeline notes](archive/superbash-pipeline-notes.md) and
[startup measurements](archive/startup-measurements.md) retain the original
tables and context.

The [pre-retirement guide](https://github.com/nurmdrafi/pi-native/blob/7983101a5ab2b5462c51f92f84adbd3f0606e216/docs/native-tools.md)
preserves the retired tool guides and their original diagrams in Git history. Earlier versions
of the current guides remain available in Git history.

### Regenerate the documentation theme

The [shared theme](assets/benchmark-theme.json) defines the colors and
typography. Refresh the styled diagrams, then regenerate the archived PNGs:

```sh
python3 scripts/render-harness-comparison.py
python3 scripts/theme-doc-diagrams.py
python3 scripts/theme-doc-diagrams.py --check
node scripts/render-diagram-pngs.mjs
```
