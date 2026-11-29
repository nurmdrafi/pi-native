# Source evidence and reporting

Before retaining a finding, re-read the cited entry point, enforcement, and sensitive operation in the reviewed revision. Check for a control that would refute it, including a framework or configuration boundary. Keep impact and confidence within what the source and existing defensive checks show.

- **Supported finding:** cite repository-relative file and line evidence, the expected rule, the affected principal and resource, the observed source behavior, severity, confidence, and the smallest fix. Describe the defensive assertion that should hold after the fix.
- **Needs validation:** separate unresolved leads from findings. Name the missing fact and the configuration, policy, or existing defensive assertion that could resolve it. Don't assign a vulnerability severity to an unresolved lead.
- **Coverage:** state the revision, components and boundaries inspected, and what was excluded or unavailable. No supported findings does not imply that excluded paths are safe.
