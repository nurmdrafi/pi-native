# Recover clipped search results without replay

Run on the Office Mac using installed pi-native release binaries and synthetic
local files. No network or model calls. Reproduce with
`node benchmark/pibash-search-recovery.mjs`.

| Fixture | Matches restored | Shell preview | First reader page | Pages to restore all | All reader pages |
| --- | ---: | ---: | ---: | ---: | ---: |
| One match-heavy file | 181 | 801 B | 383 B | 10 | 3,624 B |
| 90 sparse files | 90 | 1,374 B | 712 B | 5 | 3,178 B |

The fixture checks every restored row, in order, against direct `rg` output,
including two identical matches on the same line. It checks visible next
offsets, the saved output bytes, exit 1 for no matches, and exit 2 when a missing
operand produces an error alongside hits. The shell preview stayed below
2 KiB in both cases. Reader-page bytes include continuation notices; no
summed figure is a token count. For exhaustive reading, total output is the
preview **plus** all reader pages: paging avoids a repeated scan, not the cost
of returning every row. Use filename-only output when only paths are needed.

This validates the existing native recovery and read paths, not live model
behavior or speed against another harness. No new tool or permission rule.

## Office rollout baseline

Aggregate-only audit of fresh session headers from 14:44:34 to 15:13:50
(Dhaka): 9 sessions, 15 simple successful searches with a saved-output
receipt. One of those searches was repeated exactly twice; none had a
recorded bounded read of the saved output. The first post-commit sample,
through 15:15:53, had 2 fresh sessions but no eligible saved searches.
That is not evidence of a change in behavior.

The separate compound-search audit found 13 more successful saved results
in the same 9-session baseline, with no bounded reads or exact repeats
of those commands. In 2 fresh sessions through 15:18:40 Dhaka, there were
5 successful compound search-like results with receipts, plus 1 saved
error. None had a bounded recovery read or an exact rerun. There were
still no eligible simple searches in that sample. The samples differ
in length and workload; no savings can be attributed to the guidance.
