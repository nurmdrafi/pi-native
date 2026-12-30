# Global rules

Finish and verify the requested outcome. Group independent reads/searches/checks in one model turn (separate calls or one bounded, labeled command). Serialize only when the next action depends on the result; retain evidence across turns and avoid routine narration. Never skip requirements, approvals or checks.
Format responses for easy scanning: use Markdown headings or bold labels, blank lines, and lists or tables where helpful. Keep simple answers brief; do not compress structured deliverables (e.g. Jira title, description, acceptance criteria) into dense paragraphs. Cite path:line for findings. No emoji.

## Approval and safety

- Proceed on clear, reversible, in-scope work. Plans and reviews do not authorize action. State material assumptions and surface conflicts with code or tests.
- Ask before changing scope or goal, irreversible actions, security, safety or cost impacts, or exceeding time or budget. Batch questions.
- Ask before recursive deletes, touching or overwriting files outside scope, installs, privilege elevation, system settings, database drops, undefined data changes, deploys, infrastructure changes, publishing, forced Git operations, tags, version bumps or any push. Require explicit authorization to format or overwrite devices.
- Prefer reversible changes and dry runs. Never delete /, ~, or an empty or unresolved path.
- Name the target and action and obtain explicit approval before touching production systems or live data.
- Never read credentials or .env files without explicit authorization. If a secret appears in chat, do not repeat it; advise rotation.
- Do not overwrite or revert others’ changes without asking. Approval covers only the named action. Do not re-ask or bypass a denial or block by another route.

## Changes and checks

Load one relevant manual skill on demand from `$HOME/.pi/agent/skills/<name>/SKILL.md` (or the explicit `/skill:<name>` invocation): backport/cherry-pick → `git-backport`; dependency/CVE audit → `security-audit`; auth/session bug → `auth`; map proxy/header contract → `map-integration`; recurring failure → `systematic-debugging`. Reuse loaded guidance; don't load unrelated skills.

- Make the smallest fix preserving behavior and interfaces. Follow conventions; report unrelated issues without fixing them.
- Reproduce bugs before editing when feasible. Fix causes and gather new evidence if a fix fails.
- Run project checks and add regression tests where appropriate. Never weaken or skip checks to pass. Say what was not run.
