# Freehand Pi first-request context audit

Home Mac, Pi 1.10.0 and Freehand checkout at `119e2a6`. The offline mock
captured an ordinary first request using the configured on-disk local
profile. External packages and built-in MCP, llama.cpp, and Codemode
were excluded by the audit. A disposable HOME and the real HOME gave
identical measured context sizes under the same no-network restriction.

| Measure | Current local profile |
| --- | ---: |
| Tool schemas exposed | Superbash only |
| Automatic skill section | Absent |
| Full repository AGENTS.md occurrences | 1 |
| Exact duplicate nonblank system lines | 0 |
| System text | 3,468 bytes |
| Serialized tool schema | 605 bytes |
| Serialized request messages in the SDK fixture | 4,440 bytes |
| Pi local system-plus-tools estimate | 1,018 tokens |

A documentation-specific follow-up still received the Pi documentation
paths. The audit now asserts the single-shell default, absence of an
automatic skill section, and one copy of project guidance. Its duplicate
line count no longer prints the lines themselves.

This is an offline estimate, not live token usage or billing. It did not
identify a startup context leak. Keep existing safeguards and on-demand
features rather than cutting `AGENTS.md` or adding a context router.
