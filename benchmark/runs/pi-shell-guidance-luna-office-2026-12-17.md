# GPT Luna pilot: shortened shell recovery guidance

One synthetic saved-build-log task per arm. Before and after descriptions
and recovery guidance came from the parent of `34305cb` and `34305cb`
respectively. Both arms used `openai-codex/gpt-6-luna`, medium reasoning,
the same tool schemas, three requests maximum, and no retries. No real
commands or file reads occurred. The fixture exposed a synthetic log
through a bounded read stub; it did not emulate the full live harness.
Only aggregate provider usage and tool names were saved.

| Measure | Before | After |
| --- | ---: | ---: |
| First request input tokens | 320 | 289 |
| All reported input tokens | 1,120 | 1,027 |
| All reported output tokens | 136 | 156 |
| All reported total tokens | 1,256 | 1,183 |
| Cache reads / writes | 0 / 0 | 0 / 0 |
| Exact, verified diagnosis | Not completed | Not completed |

Both arms attempted another build first, even though the fixture supplied
a saved log. The shorter arm then requested two reads whereas the before
arm requested one read and another build. Neither observed the diagnostic
in a valid read or reached a final answer within three calls. The pilot
does not record the read arguments, so it cannot attribute the missing
diagnostic to a particular argument or to the stub's narrower contract.

The matched first request measured 31 fewer input tokens for this prompt.
The 73-token difference across the whole run is not a saving per completed
task. These are provider-reported counts, not a billing statement. Do not
treat this as a behavioral pass, quality regression, or live pi-native
benchmark. A follow-up should use the actual registered reader against a
synthetic saved log and record validated read outcomes before using live
usage totals as an optimization target.
