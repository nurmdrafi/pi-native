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
