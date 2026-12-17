# Shell search output on the Office Mac · 2026-12-17

Aggregate-only review of 25 fresh session files starting after 11:46:51 Dhaka
time. Search-shaped shell commands accounted for 121 of 197 shell results
at least 1,500 characters long. Classification is based on command shape;
this does not establish that any particular result was unnecessary.

When the task is just to identify matching files, use scoped ripgrep file
listing. Keep line-oriented searches for work that needs the matched
locations or text. Pi's shell guidance now distinguishes the two; commands
are not rewritten and the permission gate is unchanged.

    node benchmark/pibash-search-scope.mjs

The fixture has 288 matches across six files. Comparing the native shell's
visible preview, line search returned about 2 KB (clipped), versus 114 bytes
for file listing, which returned all six matching paths. Both preserve
ripgrep exit code 1 when there are no matches. This is a comparison for file
discovery on one synthetic fixture, not a claim about billed tokens or line
evidence. The script compares the compact paths against untruncated ripgrep
output.

## Line evidence on long lines

The same runner also compares scoped rg -nH to rg -nH -o for a nonempty
literal that appears on long UTF-8 lines. The latter keeps the file path,
line number, and matching substring, not the surrounding text. Use piread
around a hit when the surrounding code matters; use a per-file match cap
only for sampling.

| Visible preview | Bytes | Distinct path and line locations |
| --- | ---: | ---: |
| Full matching lines, clipped | 1,927 | 3 of 9 |
| Matching substrings with path and line number | 296 | 9 of 9 |

The compact output contained all 12 matches, including duplicates on the
same line. It kept the path for a single-file search and retained the no-match
exit status. The unchanged permission-gate parser credited only the reported
hit lines. Preview bytes are from the native fixture, not billed-token savings.
