# piedit anchor validation and recovery — implementation plan

Companion: [design and acceptance criteria](2026-12-01-piedit-anchor-recovery-design.md). Execute only after spec review. Use generated fixtures in temporary directories; do not replay against user files or copy session payloads into the repo.

## 1. Pin the reproduced failures

- Add `tests/gate/anchor-validation.test.mjs` using `validateEditAnchors` directly with explicit read coverage. Assert that `aaa` in `aaaa\n` passes; the raw and smart-quoted copies of `'foo'` are counted as two; and an absent ASCII space in `x\n` rejects promptly. Run the whitespace test in a child with a timeout and bounded heap, so the red test cannot hang or exhaust the test runner. Also cover a genuinely repeated anchor and a unique edit outside certified coverage.
- In `rust-tools/piedit/src/pipeline.rs`, add a single absent-whitespace case and a mixed batch on `– ` (en dash plus space) with edits space to `X` and ASCII hyphen to `Y`. The current mixed batch writes `XY`: the space matches in the original but disappears from the active normalized text. Expect `NOT_FOUND` for both. Keep exact-whitespace and literal-empty tests separate.
- In `tests/parity/piedit-parity.test.mjs`, use a scratch file containing `\nx` with edits `x` to `Y` and space to `X`. The current native tool writes `X\nY`; assert `NOT_FOUND` and byte-for-byte preservation after the fix. Add a successful self-overlap fixture against the native and built-in tools. Run the new tests against the current code and confirm each negative test fails for the expected reason.

## 2. Correct matching and preflight

- In the Rust `FuzzyView::find`, after the exact search of the active text misses, return an ordinary miss when the normalized needle is empty; do not pass it to substring search. Recheck during application even if the original-text pre-pass found an exact match. Route that miss to `NOT_FOUND` with a nonblank-anchor remedy. Do not change counts or output for whitespace anchors that still match exactly in the active text.
- In `extensions/permission-gate/rules/anchor-guard.ts`, normalize each needle once and reject an empty normalized needle when exact search fails, before any fuzzy scan. Preserve the existing stale check and its corrective reread for a genuinely drifted file. If exact search succeeds but the normalized needle is empty, mirror the native count using UTF-16 length minus one (clamped to zero), without enumerating positions.
- For nonempty needles, count matches in the normalized haystack, advancing by the full needle length. Retain only the first five display line numbers while counting all matches. Keep raw exact offsets and coverage, overlap, and stale checks as they are. Rerun the regressions and existing `tests/gate/region-off.test.mjs` and `tests/gate/region-warn.test.mjs`.

## 3. Improve missing-anchor diagnostics

- Add Rust red tests for single and batch misses with unique unchanged context, no common line, repeated context, and unique lines that point at different starts. Retain the existing chained-edit regression; a genuine chain must get merge advice, an ordinary miss must not. Include CRLF and missing-final-newline coverage so line hints remain 1-based in the file as read.
- In `rust-tools/piedit/src/pipeline.rs`, derive a hint only on the `NOT_FOUND` path, from LF-normalized original bytes. Index eligible lines from `oldText`, scan file lines once for their counts and first positions, and compare each uniquely matched line’s file index minus its anchor index. Return the 1-based estimated start only if all candidates agree and that start is in the file. Do not echo file contents or change matching. Apply the appropriate message for the empty-normalized case, confirmed chain, or ordinary miss.
- In the extension parity tests, assert that ordinary missing anchors still reject in both tools and leave byte-identical source, but pin the native recovery suffix separately rather than requiring identical error wording. Pin the absent-whitespace behavior as a native-only exception. Verify an unrelated failing batch leaves the first anchor unchanged, then rebuild the anchor and confirm the corrected batch applies.

## 4. Verify and document

- `cargo test --locked --manifest-path rust-tools/Cargo.toml -p piedit`
- `cargo clippy --locked --manifest-path rust-tools/Cargo.toml -p piedit --all-targets -- -D warnings`
- `node --test tests/gate/*.test.mjs tests/extensions/permission-gate-autopilot.test.mjs` and `npm run gate:eval`. Confirm unread and stale protections still hold; do not expect historical audit counts to drop immediately.
- Build once with `cargo build --release --locked --manifest-path rust-tools/Cargo.toml -p piedit`. Run the parity suite against that binary via `PI_EDIT_BIN` (make its `BIN` honor the same override in the test if needed, including transport-failure fixtures). Do not replace the live agent binary to run tests.
- Update the intentional parity exceptions in `rust-tools/piedit/README.md`. Run `npm run typecheck`, `npm run doc:check`, and `git diff --check`. Report any unavailable check or unrelated failing baseline before asking for release or commit approval.
