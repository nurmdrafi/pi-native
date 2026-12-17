# Preserve the first TypeScript error after noisy setup

The public [Codex truncation utility](https://github.com/openai/codex/blob/main/codex-rs/utils/output-truncation/src/lib.rs)
provides bounded output and explicit omission. [Oh My Pi's shell tool](https://github.com/can1357/oh-my-pi/blob/main/docs/tools/bash.md)
pairs a bounded preview with an output artifact, and the [Antigravity changelog](https://antigravity.google/docs/changelog/)
documents a memory optimization on already truncated command previews.
[Claude Code](https://code.claude.com/docs/en/how-claude-code-works) documents
the cost of output that immediately refills context after compaction. None
of those sources establishes first-diagnostic retention for this workload.
Keep the bounded preview and exact recovery, but prioritize the compiler
diagnostic through pi-native's existing formatter.

Office Mac offline A/B: actual local TypeScript compiler, setup progress
before compilation, module names printed after the first error, and
a pinned `TS2322` diagnostic. No provider or model calls.

| Native preview | Bytes before exit footer | First diagnostic | Exit | Saved output |
| --- | ---: | --- | ---: | ---: |
| Installed baseline, head/tail | 1,729 | missing | 1 | 29,152 B |
| Candidate, error priority | 2,016 | visible | 1 | 29,152 B |

Full recovery was byte-identical. Both previews fit 2 KiB including
the failure footer. The result improves diagnostic retention, not
preview size; billed token costs and latency were not measured.

Reproduce: `node benchmark/pibash-tsc-preview.mjs BEFORE AFTER` with
trusted absolute paths to the two binaries.
