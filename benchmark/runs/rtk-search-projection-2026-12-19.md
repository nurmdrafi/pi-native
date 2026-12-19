# RTK-inspired search output: offline projection

This is a benchmark, not a Superbash runtime filter. Inspired by
[RTK's command-specific formatting](https://github.com/rtk-ai/rtk#out-of-the-box-the-bash-compressor).
No RTK installation, command rewrite, tool schema, or model call.

The fixture runs real ripgrep with explicit file inputs and stable path order.
The projection groups consecutive matches under a quoted file path, retaining
each line number and the complete match text. It must round-trip to the exact
raw search output and preserve the exit status and raw-output reference. It
declines when the grouped result (including the reference) cannot fit in
40 lines and 2 KiB, saves less than 20% against raw output, or has a format
outside the initial validated shape.

| Fixture | Installed Superbash first preview | Grouped projection |
| --- | ---: | ---: |
| 24 dense hits in one long-path file | 13 of 24, 1,809 B | 24 of 24, 1,076 B |
| 21 dense hits across three files | 15 of 21, 2,000 B | 21 of 21, 1,127 B |

Seven controls declined grouping: a single short hit, one hit per file,
too many matches, a colon-bearing filename, JSON, no match, and a
pipeline. Raw-output receipts matched direct ripgrep output, with only
volatile JSON duration fields normalized. All nine expectations passed.

These are two deliberately dense fixtures, not a general token claim.
The next candidate should implement only the verified eligibility
conditions natively, leave all other output on the existing route, and
retain a valid raw-output receipt without re-running the command. Before
making it a default, test command and match parity on held-out tasks and
then compare provider input and recovery reads in a matched approved live
test.

Reproduce locally with `node benchmark/rtk-search-projection.mjs`.
