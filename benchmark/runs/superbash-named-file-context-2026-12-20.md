# Named-file inspection context

The [Luna Medium baseline](pi-native-codex-luna-medium-2026-12-20.md)
recorded five Pi-native tool calls for refactor/t1, including recovery
after a clipped broad inspection. All three baseline tasks passed.
The [expanded suite](pi-native-codex-luna-medium-expanded-2026-12-20.md)
passed 25/25 in both arms. These reports do not establish how often a
focused instruction would prevent a recovery.

The tested Superbash guidance asked for named files directly before grouping
source and tests. Existing test and recovery guidance remains available.
No command execution, permissions, output limits or Pi core changed.

The offline fixture uses the named source and test from refactor/t1
with two synthetic unrelated files. It compares a broad read followed
by a focused recovery with one focused read. Both yield the same requested
source and test content after recovery.

| Fixture path | Calls | Visible bytes | Estimated tokens |
| --- | ---: | ---: | ---: |
| Broad plus recovery | 2 | 2,600 | 650 |
| Focused read | 1 | 776 | 194 |

Pi's local estimator reports zero additional tokens for the revised
guidance. The potential saving is 456 estimated text tokens when the
focused read replaces both calls. Tool-call and message framing tokens
are excluded. This is a synthetic opportunity, not a measured live
Luna token reduction or proof that the model will follow the guidance.

Fast Anything 3.1.0 quick no-infer scan `mxvi7mgm-959b38b1c8`
verified the fixture. Its sampled daemon startup finding had 0.4% self
time and did not justify a runtime optimization. Prompt, scope and
Superbash parity tests passed, including 63 parity cases. TypeScript
checking passed.

Reproduce with `node benchmark/superbash-named-file-context.mjs`
using the installed Superbash binary.

The [live follow-up](superbash-named-file-live-2026-12-20.md) did not reproduce
the clipped read and the default prompt was restored.
