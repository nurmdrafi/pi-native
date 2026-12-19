# Native grouped search: offline candidate

Freehand branch, installed Superbash compared with an uninstalled native
candidate. The candidate defaults to the old behavior; the fixture enables
the experimental formatter explicitly. It accepts a narrow, unambiguous
literal ripgrep command calling out explicit files. It never rewrites the
shell command. It only groups consecutive file hits when it can show
every match inside the existing budget, save at least 20% vs the ordinary
preview, and point to a complete original log. Successful commands with
stderr, ambiguous paths, structured output, and pipelines fall back.

| Fixture | Installed preview | Opt-in native candidate |
| --- | ---: | ---: |
| 24 matches in one file | 13 matches, 1,809 B | 24 matches, 1,076 B |
| 21 matches across three files | 15 matches, 2,000 B | 21 matches, 1,127 B |
| 24 matches in a Unicode path with spaces | 13 matches, 1,913 B | 24 matches, 1,084 B |

Eight other cases kept existing formatting. The parity probe checked the
exit status, original structured output, and full-output file where present.
The grouped result decoded into exactly the original rows in their original
order. Volatile JSON elapsed fields were normalized in the JSON control only.
The candidate without opt-in matched existing preview behavior. There were
**11/11 fixture passes** and **168 passing Rust tests**, one existing ignored.

Reproduce with `node benchmark/rtk-search-projection.mjs /path/to/candidate`.
No model call. This is not a live token or latency claim. Do not enable by
default until an independently graded matched run proves it avoids extra reads
or saves input without losing scope, correctness, or user-visible features.
