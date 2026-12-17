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
