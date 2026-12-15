# Pi live error ledger: design

[Implementation plan](../plans/2026-12-15-pi-error-ledger-plan.md)

## Goal

Record every observable Pi error occurrence at its source in `.cache/errors/`, with one append-only NDJSON file per scope. Coverage is not limited to tools. Keep structured metadata only: recording every error does not mean copying its payload. No dependencies, session-log scans, stderr scraping, or automatic retention policy. Gitleaks setup and the historical harness watcher are out of scope.

This is a staged design. The first release uses the public extension API in the installed Pi 1.10.0. Host instrumentation is a follow-up that requires separate approval and a Pi source/release plan; it is not an implicit edit to the installed Pi package.

## Coverage and ownership

| File | First release | Host follow-up |
| --- | --- | --- |
| `tool.ndjson` | One record for each `tool_execution_end` with `isError: true`: built-in, native, extension, and nested calls, including gate blocks and validation failures. Keep the existing classifier and schema. | Keep one owner for this event; do not add a second writer for the same failure. |
| `provider.ndjson` | One record per assistant `message_end` with `stopReason: "error"`, including failed attempts before a successful retry. Use `model_response_error` rather than assuming the provider caused the failure. Do not count `aborted`, successes, or tool-result messages. | Add failures that never produce a failed assistant message only after identifying nonoverlapping capture points. |
| `extension.ndjson` | Not collected separately. Failed extension tool calls still go to `tool.ndjson`. | Capture loader and extension-runner errors at their native reporting boundaries. Do not duplicate a failure already owned by the tool hook. |
| `session.ndjson` | Not collected separately. | Capture operational session failures at the host boundary that reports them, such as failed initialization, persistence, or compaction. Don't count successful recovery as a second error. |
| `process.ndjson` | Not collected separately. | Capture reportable startup and fatal errors at Pi's top-level error boundary without changing exit behavior. A startup failure before the host hook or a hard kill cannot be guaranteed by an in-process ledger. If external process-exit observation is needed, design it separately; an exit status cannot reconstruct missing events. |

Files appear only when their scope records its first error. Retries are distinct attempts, not duplicates. Classification follows the reporting boundary, not the presumed root cause. A downstream summary or retry notification is not another occurrence. Before any host scope ships, identify its actual emission site, add a no-double-counting test, and document its remaining blind spots. The installed public extension API has `tool_execution_end` and `message_end`, but no catch-all error event; Pi's runner error listener is a host interface, not an extension hook.

## Records and write path

- Every record contains `ts` (UTC ISO timestamp at capture) and `kind` (a fixed classification). Tool records also contain the existing validated `tool` identifier and optional numeric `exitCode`. Provider records initially contain only `ts` and `kind`. New fields for host scopes require explicit allowlisting and privacy tests.
- Never serialize event objects, arguments, paths, prompts, output, stack traces, raw error messages, credentials, or session identifiers. Use a closed mapping from scope to filename. Preserve tool-name normalization and the existing bounded classification of tool result text; do not persist that text.
- Use the existing dependency-free synchronous append pattern: private directory and new-file permissions (`0700` and `0600`), no-follow and nonblocking flags on file open, and a check that the opened file is a private regular file. Reject a symlink or insecure directory at the ledger directory itself and do not rely on permissions of the new leaf to legitimize an unsafe path. Keep the ledger in a checkout controlled by the user; this is not a defense against a malicious same-user process replacing ancestor directories concurrently.
- Serialize each record to one buffer and append it with one write so independent Pi processes can share a local ledger without read-modify-write or rotation races. Treat a short write as a ledger failure; do not retry blindly or claim crash-proof delivery. Disk-full, partial writes, and process termination can still lose records or leave a torn line. Emit a generic warning at most once per affected scope per extension load, with no paths or payloads, and leave the original Pi result untouched. Do not log ledger failures back into the ledger.

## Storage and rollout

`.cache/` is already ignored. Files grow with observed failures until the user takes action; there is no size cap, rotation, expiration, truncation, or deletion. Do not create a second file for the tool scope. The previous `.cache/tool-errors/events.ndjson` and any `events.previous.ndjson` are historical after cutover. Leave both untouched: no automatic import, merge, rename, or deletion. If a combined history is later needed, do it explicitly with all writers stopped, private backups, validation of the inputs and merged file, and verification before any removal. No migration is required for new capture.

Reload the auto-discovered extension with `/reload` in each running interactive Pi instance, or restart the instance if reload is unavailable. Old processes keep using the old path and rotation logic until reloaded or stopped. Capture starts when the new extension loads; there is no backfill. Host-side hooks, if later approved, would require starting Pi with a build containing those hooks.

## Acceptance evidence

1. Focused tests verify successful calls and cancellations are skipped, tool failure classes and privacy are unchanged, failed assistant responses (including failed attempts before success) are recorded, and tool and provider records never cross files.
2. Keep appending past the former 1 MiB threshold. Check all records remain in their scope file, no second tool ledger is created, and both seeded legacy files remain byte-for-byte unchanged.
3. Check file and directory modes, reject unsafe paths without touching targets, and show that write failures warn without changing Pi results. Verify ignore rules for all five paths.
4. In an isolated, credential-free Pi 1.10.0 session, verify a real finalized tool failure and a local, simulated provider failure reach the expected hooks without a session scan. Verify reload pickup and retry semantics there if supported by the fixture; distinguish live evidence from fixture-only coverage in the report.
5. Update `docs/harness-watch.md` and `CHANGELOG.md` for actual coverage, new paths, growth, untouched legacy files, and reload. Leave unrelated worktree changes, the historical watcher, and Gitleaks setup untouched.
