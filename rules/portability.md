---
owner: skills/harness-engineer/SKILL.md
---
# Portable paths and commands

- Keep code, fixtures, docs and generated records free of machine, user-home and device paths. Use checkout-relative paths or placeholders in tracked output. Use `~/.pi/agent` in prose for the default agent home; resolve the configured root or home directory at runtime in code. A literal `~` is not expanded by filesystem APIs.
- Derive paths from the owning repo or skill, argv, environment or the script's location. Do not bake a producing machine's paths into reports or manifests. Write for the project's supported platforms; in the harness, use compatible macOS/Linux flags or branch explicitly.
