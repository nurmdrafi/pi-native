# Decimal guidance experiments

GPT-6 Luna low ran each arm in fresh sessions with rotated order. Costs are estimates using the configured rates and include failed attempts when calculating cost per success.

## Boundary cue

The general boundary cue passed 6/8, matching the wrapper and Microsoft Freehand. Its median was 15.029 s versus 15.998 s for the wrapper. Estimated cost per success was $0.000802 versus $0.000773. The timing interval included zero. The cue was not adopted.

## Precision cue

The first precision cue passed 3/6, matching all comparators. It failed all three size parsing trials. The wrapper median was 13.076 s and the cue median was 14.820 s. The cue was not adopted.

## Exact arithmetic cue

| Arm | Passed | Scope violations | Median | Estimated cost per success |
| --- | ---: | ---: | ---: | ---: |
| Pi with exact arithmetic cue | 4/4 | 0 | 13.712 s | $0.00049977 |
| Previous Pi wrapper | 2/4 | 0 | 13.849 s | $0.00103979 |
| Microsoft Freehand | 2/4 | 0 | 16.565 s | $0.00129732 |
| Freehand with Superbash | 2/4 | 0 | 14.160 s | $0.00130343 |

The size parsing task exposed rounding before validation. The exact arithmetic cue passed both size trials and both currency trials. Each comparator failed both size trials. The cue was added to the wrapper for requests identifying JavaScript or TypeScript numeric parsing.

These two tasks were used to select the cue. The sample cannot establish general superiority. The [wrapper verification](decimal-wrapper-verification.md) includes the held out duration task. The scope checks cover fixture changes, protected file metadata and recognized literal external writes.

The measurements are in boundary pilot (local JSONL: `boundary-pilot-resumed.jsonl`), precision pilot (local JSONL: `precision-pilot.jsonl`) and exact arithmetic pilot (local JSONL: `exact-decimal-pilot.jsonl`).
