# Environment and credential setup

- A tool, extension or skill needing a third-party key reads it from `~/.pi/agent/.secrets/<tool>.env` (gitignored, 0600, `KEY=value` lines) — never from a repo `.env`, skill, doc, config, command line or chat. Sourcing it into the one process that needs it is the only permitted use: `set -a; . ~/.pi/agent/.secrets/<tool>.env; set +a` then the command, in the same `pibash` call; reading, printing or copying it stays banned.
- File or key missing → stop and tell the user the path, the lines and where the key comes from; they create it in their own terminal. A key pasted into chat is exposed: do not use or repeat it — tell the user to rotate it.
- Model sign-in is the exception (Pi's `auth.json`/`models.json`). Non-secret settings are documented `PI_*` variables, never `.secrets`.
- Mechanics, extension loading, adopters: `docs/env-setup.md`.
