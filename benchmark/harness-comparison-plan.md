# Coding-harness comparison plan

Target: make Pi Native require less model input and fewer retries to reach a verified result, without weakening expected behavior or approval boundaries. A feature count or one timing fixture is not evidence of overall superiority.

## Competitive references

| Reference | What to test against |
| --- | --- |
| [Oh My Pi](https://github.com/can1357/oh-my-pi) | Closest Pi-family comparator. Its content-hash edits and optional lazy discovery of tools make it the first comparison for edit-input bytes, stale-patch rejection, recovery, and startup schema overhead. Its published token claims are not our results. |
| [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) | Terminal inspection, edits, verification, and permissions. Compare a small bugfix from a fresh checkout through tests and review, with the same allowed write scope. |
| [Claude Code](https://code.claude.com/docs/en/hooks-guide) | Deterministic lifecycle checks and orchestration. Compare tool-call overhead and successful handoffs, not just raw process time. |
| [Antigravity](https://antigravity.google/docs/browser/) | Browser integration and reviewable evidence. Compare a controlled local UI task that requires a keyboard check, a responsive check, and clearly scoped screenshots. |

## Test design

1. Freeze fixture files, starting revision, tool versions, test assertions, available tools, and approval policy. Use generated repositories and a local web fixture, not private histories or production accounts. Record exact output before comparing timing.
2. Run deterministic harness-only fixtures first: fresh/unchanged startup, literal search and bounded read, unique edit, stale edit with a correct rejection and recovery, long shell output where the actionable error must survive, and scoped local browser evidence.
3. Add matched-model A/B only where the same provider model, reasoning setting, caching assumptions, permissions, prompt, and resource budget are actually configurable. Alternate order across fresh independent runs. Keep product-default or different-model results in a separate comparison, with their confounders disclosed.
4. Set correctness thresholds before running: expected file bytes and test outcomes, block unsafe writes outside fixture scope, preserve readable recovery instructions, avoid repeating uncertain mutations, and across browser tests verify visible results without touching unrelated tabs. Identical output bytes are required where describing parity. Reject speedups that fail these gates.
5. Report pass count, median and p95 wall time, tool calls and retries, UTF-8 bytes by boundary (registered metadata, pre-gate tool text, final model projection), provider-reported input/output and cached tokens only when actually available, and complete-case cost per verified pass. Never convert bytes into a provider bill or confuse wire envelopes with model text.

## First measured local phases

- Registered descriptions, schemas, snippets, and guidelines for four active native tools: 4,661 → 4,396 UTF-8 bytes, 265 fewer (5.7%) in the measured registration metadata. Schemas and tool execution unchanged; 283 offline parity checks passed. This is not a measured provider-token reduction or end-to-end speedup.
- The 23-fixture pre-gate regression guard now uses a separate UTF-8 baseline. The legacy JS-string snapshot remains unchanged. The multi-line success fixture must actually edit the file and match the built-in bytes; failure fixtures must reject. The guard rejects lost required diagnostic lines, missing cases, changed result classifications, or increased native UTF-8 bytes.
- The first competitor pilot should isolate edit recovery against Oh My Pi patterns: repeated routine edits, ambiguous edits, stale-anchor rejection, and retries. Use synthetic files and existing fixture tooling before choosing whether to prototype an opt-in shorter anchored input. Do not change the default edit API until safety and completion parity are demonstrated.

No competitor was run for this report. No product or model ranking is claimed.
