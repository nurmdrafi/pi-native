# Microsoft FreeHand vs gated FreeHand Pi: build recovery

Home Mac, FreeHand 0.1.5 and Pi 1.10.0 using the `freehand` profile at
`fe82e95`. Eight interleaved runs per harness per arm in fresh synthetic
config directories. No external requests, model inference, account data,
or real project files. A loopback provider supplied identical sequential tool
calls; both profiles exposed only Bash. Pi's normal gate and output handling
stayed active. This is not a comparison at matched permission boundaries.

Each run executed a real Node syntax check on a synthetic invalid module.
The fixture wrote the full log once and either streamed it inline or returned
a short failure notice. The replay then found the actual syntax error with
a targeted search, applied a fixed repair, and ran the check again. The grader
required the original syntax diagnostic, corrected source, the final value
assertion, and exactly two check runs with statuses failure then success.

| Mode | Harness | Pass | Total p50 | Request bytes across five calls | Last request bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| Raw log | FreeHand | 8/8 | 360 ms | 184,828 | 45,918 |
| Raw log | Gated FreeHand Pi | 8/8 | 504 ms | 34,065 | 7,728 |
| Bounded output | FreeHand | 8/8 | 355 ms | 21,200 | 5,008 |
| Bounded output | Gated FreeHand Pi | 8/8 | 503 ms | 25,457 | 5,574 |

All runs had four executed shell calls. Pi kept much less raw output in
subsequent requests (82% fewer bytes across the raw-log arm). When both
harnesses deliberately saved and filtered the log, FreeHand was about 17%
smaller than Pi and finished sooner. These are uncached wire bytes, not billed
tokens. Timings include fresh launch and fixture execution; the provider
followed a script and did not decide which recovery strategy to use.

Keep bounded output as the recommended strategy for ordinary Pi rather than
building another shell runtime on the strength of this fixture. For a
like-for-like comparison of model autonomy, use equally isolated disposable
environments. Do not remove the host gate to make a benchmark appear fair.
