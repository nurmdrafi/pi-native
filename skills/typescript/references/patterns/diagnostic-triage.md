# Diagnostic triage and staged migrations

Use this guide when a check fails, a change affects a shared type boundary,
or one edit produces errors across multiple files.

## Reproduce the project's check

1. Use the affected package's existing check script from the same workspace
   and with its pinned compiler. If there is no script, select the actual
   config with the installed local compiler, such as
   `node node_modules/typescript/bin/tsc --project tsconfig.json --noEmit --pretty false`.
   For a project-reference workspace, use the repository's established
   build/check entry point; an empty solution config alone is not coverage.
2. Do not pass individual source filenames to a project check. Those
   arguments bypass config lookup, and TypeScript 6 reports `TS5112` when
   the config would be ignored. Fix the invocation rather than using
   `--ignoreConfig` to silence it.
   See [the TypeScript compiler note](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html#specifying-command-line-files-when-tsconfigjson-exists-is-now-an-error).
3. Separate compiler diagnostics from permission refusals, setup failures,
   and missing output. If the preview was clipped, read only the saved
   diagnostic window before considering another run. If an edit was rejected,
   repair the anchor from the original file; an atomic rejection is not a
   typecheck result.

## Shrink the change, not the type checker

- Capture a baseline with the same command, compiler, cwd, and config.
  Group errors by the type contract they share. Start with the producer,
  such as a selector input, reducer state, or decoded response, rather than
  adding casts to each consumer. Use one failing call and its declared type
  to check that the proposed boundary really explains the cascade.
- Migrate one boundary at a time. For a Redux store, keep the public state
  shape compatible while typing one slice and its selectors, then run the
  same check before removing the shared assertion. If new errors spread
  across unrelated consumers, reduce the patch and stage the migration.
  Do not weaken strictness to clear the error count.
- Check behavior where it can change: a focused test for selectors, reducer
  transitions, or runtime validation; accepted and rejected compile-time
  cases for type-only API changes. Report the exact checks and distinguish
  pre-existing diagnostics from new ones.

## Compare without rereading both logs

For complete plain compiler logs from the same check, pass both saved files
and the actual process exit codes to the local helper, from the skill directory:

    node scripts/diagnostic-delta.mjs BEFORE_LOG BEFORE_EXIT AFTER_LOG AFTER_EXIT

It counts diagnostic headers and reports new and resolved groups by code.
File, code, and first-line message identify a group; line shifts alone do
not. Repeated diagnostics count separately. The output contains no paths
or messages. A failed run without comparable diagnostics is not clean.
The helper is a triage aid, not proof that the same errors moved or that
runtime behavior is unchanged. Do not use clipped previews as inputs.
