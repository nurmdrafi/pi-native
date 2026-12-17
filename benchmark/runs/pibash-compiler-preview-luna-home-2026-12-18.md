# Native compiler preview: GPT Luna token A/B

Home Mac, December 18, 2026 (Dhaka). Runner at `d1609dd`. Native pibash binaries built offline in separate target directories from `23b88ee^` and `23b88ee`; the fixture runs the actual local TypeScript compiler through a synthetic Node build wrapper. Both binaries returned exit 1 and byte-identical saved logs before sanitizing paths. The older preview hid the diagnostic; the newer preview retained it. Same GPT Luna model, prompt and native piread tool in both arms. Exact expected result: TS2322 at src/first-error.ts:1:14.

| Measure | Old preview | Diagnostic retained |
| --- | ---: | ---: |
| Exact diagnosis | Correct | Correct |
| Provider requests | 2 | 1 |
| Saved-log reads | 1 | 0 |
| Total tool evidence supplied | 2,347 B | 1,690 B |
| Provider-reported tokens | 1,582 | 763 |

The diagnostic-first preview saved **819 tokens (51.8%)** on this one matched task by avoiding a model request and saved-log read. All three requests reported usage. Do not extrapolate this percentage to all shell commands. The Home Mac's existing installed binary still omitted the diagnostic on this fixture; the measured improvement is in a locally built candidate. No installed binaries were changed.
