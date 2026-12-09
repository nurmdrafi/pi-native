# Context by anchor, not by line number

## Trigger

You hold a match's line number (from `rg -n`, a gate message, a stack trace) and
want the N lines after or around it — a function body, a props block, the lines a
block named — before editing or to confirm a contract.

## Mistake shape

Compute a range from the hit and read it with `sed -n`. The pibash read-coverage
gate blocks `sed -n` as a reader bypass, and each retry recomputes numbers that
have already drifted, so the "corrected" range is blocked again — three
gate-blocked retries for one fact:

```bash
rg -n "handleExport" src/pages/List.tsx | cut -d: -f1   # 412
sed -n '412,440p' src/pages/List.tsx                     # blocked: reader bypass
sed -n '413,441p' src/pages/List.tsx                     # blocked again; numbers drifted
```

## Fix

Let the tool anchor on the match; line numbers are output, never input.

```bash
# N lines after a match: the context travels with the hit, no arithmetic
rg -n -A 28 "const handleExport" src/pages/List.tsx
# N lines around a match, or several anchors in one call
rg -n -B 3 -A 12 "columns|handleExport" src/pages/List.tsx
```

When the next step is an edit, use the reader's anchor — one call returns a
merged window around every match (the gate's own stated remedy):

```text
piread path=src/pages/List.tsx hits="handleExport"
```

Read a file in full (`piread` with offset/limit taken from a tool's own output,
never hand-computed) only when you will edit it.

## Evidence

- verify-admin-dashboard-v3 frontend session on `dev` (self-learn audit,
  2026-12-08): three reader-bypass blocks on `sed -n 'A,Bp'` after `rg -n | cut`
  line arithmetic. Audit record:
  `~/.pi/agent/sessions/--Users-nur-Barikoi-verify-admin-dashboard-v3--/2026-12-08T05-51-35-568Z_01a25435-188f-7208-8cf5-8ea490e5f71c.jsonl`.
- Gate text: `~/.pi/agent/extensions/pibash/index.ts` ("Open files with piread
  instead of cat/head/tail/sed -n; a reader-bypass block names the shape to
  change") and `~/.pi/agent/extensions/permission-gate/rules/read-coverage.ts`.
