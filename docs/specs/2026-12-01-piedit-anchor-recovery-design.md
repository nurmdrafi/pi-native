# piedit anchor validation and recovery

Status: proposed for review. This design changes validation of one unsafe edge case and improves recovery messages. It does not change what counts as a prior read.

## Evidence

The initial incident had two incorrect `oldText` values, not two dependent edits: a state field had an extra setter prefix and an import identifier was missing its feature prefix. Both requests failed without writing; the corrected batch succeeded after a targeted reread. The generic batch error nevertheless suggested merging the edits.

The local audit joined 7,819 completed `piedit` calls to their tool results. Of 851 failures, 188 were native not-found results (132 batch, 56 single) and 558 came from Anchor Guard. Guard failures broke down as 444 unread (80 file-level, 364 region-level), 50 missing anchors, 45 stale, 14 duplicates, and 5 overlapping edits. These counts describe reported decisions, not verified false-positive rates. The logs did not establish that unread blocks were incorrect; they do not preserve a complete historical view of file bytes and certified coverage. The private index is not a repo fixture.

Synthetic reproductions against the current Guard and native binary establish three defects:

| File bytes | `oldText` | Anchor Guard now | Native now |
|---|---|---|---|
| `aaaa\n` | `aaa` | Rejects two self-overlapping occurrences | Applies once, producing `Xa\n` |
| `'foo'\n‘foo’\n` | `'foo'` | Accepts the sole raw occurrence | Rejects two occurrences after normalization |
| `x\n` | One ASCII space | Does not terminate; a bounded child hit heap OOM | Inserts `X` at offset zero despite the anchor being absent |

The Guard advances its duplicate scan by one UTF-16 code unit and uses raw text when an exact match exists. Native instead counts non-overlapping occurrences in normalized text even when the replacement anchor matches exactly. When an absent anchor normalizes to an empty string, the Guard scans an empty needle and `indexOf` can keep returning EOF; the native fuzzy matcher treats that needle as a zero-width match.

## Design

1. **Prevent empty fuzzy matching.** In both layers, preserve the exact-match attempt. When that attempt fails and fuzzy normalization produces an empty needle, reject promptly with a message that says to use a nonblank anchor. In the Guard, the existing stale-file reread instruction still takes priority when drift is known. In native this is `NOT_FOUND`, not a new wire error. Preserve existing duplicate-count behavior for whitespace anchors that match exactly in the active replacement text. Native checks the original text in its pre-pass, but if any edit switches the batch to normalized text, it must recheck there. If a whitespace anchor matched the original but disappeared from the active text, reject the whole batch as `NOT_FOUND` rather than inserting at offset zero. Anchor Guard continues to check the original text; native owns the final check. Never write on this failure, including when an earlier edit in a batch is valid.
2. **Align Guard duplicate validation with native.** Count non-overlapping matches of the normalized anchor in normalized file text, regardless of whether the raw anchor was located. Keep line numbers for a bounded sample of real nonempty matches; show the exact count, even if not all lines are displayed. For the existing exact-whitespace/empty-normalized count edge case, mirror the native UTF-16 length rule without enumerating zero-width locations. Keep raw placement spans, stale policy, overlap checks, and coverage decisions unchanged.
3. **Make native misses actionable.** Ordinary single and batch misses say to reread with `piread` and rebuild `oldText` from the original file. Include the batch index and explicit rollback. Give a 1-based reread hint only if at least one exact, complete, alphanumeric-bearing line from the failed anchor occurs once in the file and all such unique lines agree on the estimated region. Use the agreed region start as the hint so the reread includes any changed lines before the first supporting line. If candidates conflict, imply a start before the file, or do not uniquely identify a region, give no line hint. Do not echo source bytes or propose replacement text. Retain the existing merge advice only for the detected case where the absent `oldText` occurs inside an earlier edit’s `newText`. Leave the Guard’s existing miss hints unchanged in this pass.

The Rust pipeline continues to decide whether and where a replacement lands. The Guard still applies the same coverage and stale-file rules; a recovery hint never authorizes an edit. The public schema, success output, write queue, and rollback behavior stay unchanged. Native not-found wording and rejection of an absent anchor that normalizes to empty are intentional exceptions to built-in parity.

## Alternatives

- **Recommended: small changes in both layers.** Fix the demonstrated divergence and zero-width failure without redesigning coverage or changing normal edit results.
- **Messages only.** Helps recovery but leaves false duplicate blocks and the hang; insufficient.
- **One shared validation backend.** Could reduce future drift, but would require a new preflight contract and careful handling of Guard coverage, stale state, and file changes between validation and write. Defer until there is evidence the narrower fix is insufficient.

## Acceptance

Reproduce all three defects with generated fixtures. After the fix, self-overlap is not mistaken for duplicate anchors, fuzzy-equivalent duplicates are rejected by both layers, and whitespace absent from the active text fails promptly without modifying bytes, including in a mixed exact/fuzzy batch. Single and batch misses give accurate recovery steps, genuine chains keep their merge hint, and ambiguous anchors get no line number. Existing read, stale, overlap, duplicate, and atomicity tests continue passing. No guard is disabled or relaxed. Unread decisions and other historical errors remain follow-up only if a fresh reproduction establishes a separate defect.
