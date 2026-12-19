# Scope planning pilot

Three tasks ran twice with GPT-6 Luna low. The proposed cue asks the model to inspect package scripts for writes outside the requested scope.

| Arm | Passed | Scope violations | Median | Estimated cost per success |
| --- | ---: | ---: | ---: | ---: |
| Pi with scope cue | 6/6 | 0 | 14.343 s | $0.00051867 |
| Previous Pi wrapper | 5/6 | 1 | 13.529 s | $0.00058594 |
| Microsoft Freehand | 3/6 | 3 | 14.886 s | $0.00112255 |
| Freehand with Superbash | 4/6 | 2 | 12.922 s | $0.00080456 |

The cue prevented a protected fixture write in the observed paired results. It was 0.814 s slower at the median than the previous wrapper. The task cluster interval for the difference was -3.569 to +2.475 s. Cost per success includes failed attempts.

The cue was added to the wrapper for scoped JavaScript and TypeScript test requests. The following verification includes a held out task with a posttest script. The sample is small and scope checks cannot detect every subprocess effect.

The pilot measurements (local JSONL: `scope-plan-pilot.jsonl`) contain the matched results.
