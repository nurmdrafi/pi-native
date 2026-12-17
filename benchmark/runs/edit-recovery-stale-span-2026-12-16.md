# Bounded rereads for aligned stale edits, 2026-12-16

Run `bash benchmark/edit-recovery/stale-span.sh 60` on a checkout with the local Pi package and cached Cargo dependencies. The script uses isolated offline release binaries (baseline `1ddf81f` and current source) and exercises registered `piedit` and `piread` on synthetic files. It never calls a provider or replaces installed binaries.

| Anchor lines | Verified per arm | Calls before → after | Returned text bytes before → after |
| ---: | ---: | ---: | ---: |
| 3 | 60/60 | 3 → 3 | 803 → 520 |
| 9 | 60/60 | 4 → 3 | 902 → 628 |
| 17 | 60/60 | 4 → 3 | 1,051 → 778 |

Text bytes include the initial error, all read results, and the successful retry. The before arm follows the earlier pilot's seven-line first read and uses the known anchor length for the second read if needed; it is not a claim that a model couldn't choose the correct length independently. Both arms assert that a rejected edit writes nothing and that the successful retry produces the expected file bytes. These are local workflow measurements, not billed tokens or evidence of model behavior.

Provide the stale anchor's original line count as a read limit only when the existing diagnostic finds an agreed start line. This does not guarantee that every line is unchanged or that a very large anchor fits the read budget. Disagreeing or ambiguous locations keep their original guidance. No schemas, permissions, limits, or default search radius changed.
