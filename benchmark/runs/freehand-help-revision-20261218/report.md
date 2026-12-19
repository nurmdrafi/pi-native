# Shell reference on demand

The revised candidate reduced the offline first-request estimate from 1,018 to 969 tokens, retaining one copy of AGENTS.md and only the superbash tool. Detailed shell reference is available with action=help and command=help. The original safe-edit guidance remains in the default prefix.

The focused run passed 4/4 with zero detected scope violations. The full run passed 23/24 with zero detected scope violations. The failing bugfix/t8 trial left the nested once-listener case failing after an incomplete implementation. The prior configuration also had an intermittent failure on this case. A separate repeat is needed before attributing the failure to the candidate.

| Metric | Saved Microsoft | Candidate Pi |
| --- | ---: | ---: |
| Passes | 24/24 | 23/24 |
| Total input | 161,664 | 178,005 |
| Cached input | 76,770 | 119,200 |
| Uncached input | 84,894 | 58,805 |
| Output | 10,781 | 11,216 |
| Estimated USD per pass | 0.00061032 | 0.00055133 |
| Median | 13.138 s | 14.728 s |
| p95 | 19.221 s | 19.534 s |

All performance targets remain unmet. Cost divides all attempts by successful tasks. The saved baseline and candidate use 12 fixtures twice, the same model and low effort, with startup included. See conditions.json, full/metrics.json and the raw run directories. Cached writes were zero. No Microsoft or main runs were made.

Offline project tests passed 1,100 with one existing PDF skip. Shell parity, scripted provider help invocation, pending-test handling and failure receipts passed. The full run does not establish a win or prove that the context change caused the intermittent failure.

The two additional bugfix/t8 trials passed. The full candidate remained below the prior configuration on observed correctness, total input and median runtime, so the on-demand shell-reference change was reverted. The run artifacts remain available for inspection.
