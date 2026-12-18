# Pibash architecture audit

The reference inventory found 268 text files and 1,230 matching lines at audit
time. Run `node benchmark/audit-pibash-references.mjs` for current paths and
line numbers. It scans tracked and nonignored source files, excluding credential
paths, generated build trees and symlinks. Historical reports remain historical.

The audit corrected stale daemon and diagnostic documentation, added the
missing media-viewer inventory entry, and fixed subagent default extension
resolution when `PI_CODING_AGENT_DIR` is set. A regression covers that setting.
The optional `safe_bash` worker tool still wraps Pi's built-in Bash by design;
ordinary wrapper shell calls use `pibash`. Permission-gate remains opt-in.

Verification passed 1,022 Node tests with 4 skipped, 508 subagent tests, and
428 Rust tests with 1 ignored. Typecheck, agent lint, context budget, prompt
audit, six offline profiles and `git diff --check` passed. `doc:check` still
reports one unrelated command-parser finding in `docs/freehand-experiment.md:97`.

Live Luna low probes passed prompt expansion, skill expansion, `bugfix/t6`
and `feature/t3`. The four sessions used 5, 4, 4 and 5 model calls, with
standard API-equivalent costs of $0.00056895, $0.00063769, $0.00037070 and
$0.00056877 respectively. These are whole-session costs.

The matched 24-session comparison is in [Luna token accounting](luna-token-accounting-2026-12-19.md).
All arms passed 8/8. The wrapper's estimated cost was 2.3% below Freehand with
pibash, with a task-level interval spanning zero. Broader superiority remains
unproven. Scope validation checks literal evidence and cannot prove safety.
