# Corrected GPT Luna A/B: optional scripts vs ordinary tools

December 17, 2026, home Mac. Runner at `8eb8e18`, GPT Luna medium, same six synthetic prompts and allowlisted evidence as the first ordinary-tool run, with explicit one-command instructions and a shared skill criterion. Both arms could use ordinary tools; only one could also select a reusable script. One run per arm and prompt, alternating order.

| Measure | Ordinary only | Ordinary + scripts |
| --- | ---: | ---: |
| Strict passes | 4/6 | 4/6 |
| Expected evidence reached | 5/6 | 6/6 |
| Rejected executable calls | 0 | 0 |
| Requests | 10 | 11 |
| All provider-reported tokens | 3,274 | 4,747 |
| Two jointly passing applicable tasks | 1,327 | 1,804 |
| No-match task, no tools | 284 | 389 |

Script-enabled used **477 more tokens (+35.9%)** on the two jointly passing applicable cases. They were Git counts, where both chose the ordinary tool (689 vs. 965 tokens), and the staged whitespace check, where the enabled arm chose the script (638 vs. 839). Three script calls ran in the enabled arm overall. No commit or push ran, and the fixture was unchanged. All 21 requests reported usage, none cached. One ordinary-only turn exceeded the harness's tool-call budget before any tools ran. Other failed rows had evidence but did not pass the answer grader; the benchmark does not retain answer text, so those failures cannot be attributed to incorrect reasoning versus grader wording from this run.

Do not force scripts for a single cheap command. These six short tasks did not show savings from adding the selector beside equivalent ordinary tools. The [shell-alias comparison](workflow-selector-luna-ab-home-2026-12-17.md) measured a different baseline. Test independent-script composition and real reductions in returned data or tool turns before adding more always-advertised instructions.
