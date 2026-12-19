# Current Freehand Pi startup: cache reuse and RPC warm-up

Home Mac, Pi 1.10.0 on `freehand` at `b75f139`. Twelve interleaved fresh
processes per condition, ordinary CLI with the current local profile staged
in a disposable directory. The same extensions, context guidance, skills and
prompts remained available; external packages were omitted. The local mock
verified that Superbash was the sole active tool and that the pidx command was
available. No remote model or tool ran. This times launch to first scripted
request, not TUI usability or task completion.

| Cache condition | First request p50 / p95 ms | Exit p50 / p95 ms |
| --- | ---: | ---: |
| Empty transform cache | 301.1 / 320.6 | 309.5 / 329.4 |
| Reused transform cache | 133.3 / 140.0 | 137.1 / 143.8 |
| Empty cache, then RPC `get_commands` warm-up | 170.8 / 175.1 | 175.3 / 179.7 |

The RPC warm-up itself took 299.3 ms at the median. Exit including the
warm-up was 475.1 ms median, versus 309.5 ms without a warm-up on an empty
cache. Keep natural cache reuse. Do not add a warm-up to every launch;
it can move one-time work outside a later interaction, but adds total work.
The roughly 0.17 s cold-to-warm gap is not evidence for removing extensions
or thinning the prompt.

In a separate inspection of 24 saved Freehand trials, exact repeated
blocks in successful shell output accounted for 2,084 of 67,960 bytes
(3.1%) across three trials. This is an upper bound before replacement
notices, not input-token savings. The latest real Home Mac logs still used
the earlier shell, so there is no new post-rollout repeat blocker to fix.
Skip broad response deduplication.

Reproduce the startup measurement with
`node benchmark/freehand-startup-cache.mjs`. The repeated-block audit is
`benchmark/audit-repeated-tool-blocks.mjs`; it consumes the locally retained
results and does not save transcript text.
