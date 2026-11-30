---
name: source-security-audit
disable-model-invocation: true
description: Review authorized source for trust-boundary defects and report verifiable findings, coverage gaps, and fixes. Use for source or diff security reviews, not scanner CVE triage.
---

# Source security audit

Use a read-only review of the authorized source and named revision. In a focused review, follow the changed code and its direct callers; in a repository audit, record the components inspected and any boundaries left out. Do not infer coverage from a checklist alone.

1. Identify entry points, trusted and untrusted data, and the ownership or privilege boundary expected at each sensitive operation.
2. Trace the data or permission decision from input to enforcement and the sensitive operation. Read the actual caller, validation, configuration, and existing defensive assertions before drawing a conclusion. Search for alternate callers and contradicting controls; lower confidence if a required assumption cannot be checked.
3. Report each supported policy violation with `file:line` evidence, the affected boundary, the safe high-level impact, severity, confidence, and the smallest effective fix. Name the behavior a defensive regression test must assert, such as rejecting access from the wrong account. Keep hypotheses separate from findings and list unverified scope.

Use source evidence and existing defensive checks; do not write or run exploits, vulnerability reproductions, attack payloads, active scans, or offensive agent workflows. Do not probe live services, use secrets, alter the target, or delegate verification automatically.

## Local references

- [Data isolation and lifecycle](references/data-isolation-and-lifecycle.md) for tenant boundaries, derived copies, and deletion or revocation.
- [Source evidence and reporting](references/validation-and-reporting.md) for separating findings, unresolved leads, and coverage limits.
