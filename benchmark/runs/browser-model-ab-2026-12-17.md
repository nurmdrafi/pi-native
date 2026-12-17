# GPT Luna browser pilot · 2026-12-17

One test fixture in temporary Google Chrome profiles on the office Mac. Both arms used Pi's OpenAI Codex provider, `gpt-6-luna`, medium reasoning, and the same task: click “Update preferences” and verify the confirmation. The runs used the same pi-native browser bridge with different allowed tool sets, not two harness releases.

| Arm | Requests attempted | Browser calls | Browser reply bytes | Reported tokens | Outcome |
| --- | ---: | --- | ---: | ---: | --- |
| Raw | 2 | Snapshot | 622 | 249 on the completed response | Second provider request hit the 40-second deadline; no click occurred. |
| Compact | 4 | Find, click, find | 233 | 1,403 | The click changed fixture state and the model chose a compact lookup afterward. The first grader only counted waits as confirmation, so the original run was not marked fully verified. |

The compact arm used a 90-second per-request deadline after the raw deadline expired. **This is not a valid token A/B comparison**: the raw run did not finish, the deadlines differed, and the grader was expanded afterward to accept an exact confirmation UID from `__find__`. The expanded grader passed offline; no additional provider requests were made. The raw snapshot was larger than the entire observed compact tool output, but these are bytes, not token savings.

The pilot is opt-in. Get approval for the model and request budget before running it. The runner caps requests at five per arm with provider retries disabled and exposes only selected browser functions on the synthetic fixture.

```sh
node benchmark/browser-bridge-smoke.mjs '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' --model-ab "$PI_SDK_ENTRY"
```

## Matched rerun on the same fixture

Both arms used `gpt-6-luna` with medium reasoning, the same 90-second request timeout, and no retries. Both used four requests and three browser calls (eight provider requests total).

| Arm | Browser steps | Reply bytes | Input | Output | Total tokens | Elapsed |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Raw | Snapshot → click → snapshot | 1,450 | 1,944 | 72 | 2,016 | 13.7 s |
| Compact | Find → click → find | 245 | 1,321 | 84 | 1,405 | 7.8 s |

The fixture independently confirmed that both arms changed the intended state. Both finished normally. Compact lookup was recognized as model-side confirmation; the raw arm chose a final snapshot, which the grader did not yet accept. The grader now recognizes an exact visible status in a raw snapshot; that change was tested offline, not used to retroactively rescore the model run.

The compact arm used **611 fewer total tokens (30.3%)** and sent **1,205 fewer tool-output bytes (83.1%)** on this fixture. Neither arm reported cached tokens. This is one run per arm, not a general estimate of production savings or latency.
