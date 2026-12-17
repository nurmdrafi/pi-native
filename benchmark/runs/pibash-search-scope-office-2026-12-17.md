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
