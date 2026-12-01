# Environment and credential setup

- An unset variable does not mean credentials are missing. If the tool has a documented private config, name that file and ask permission to load it for the requested run before asking the user to export or recreate credentials. An explicit request to check or use that exact file authorizes the scoped check or load; don't ask twice. Permission for model spend alone does not authorize secret-file access.
- Load only the named tool config (`~/.pi/agent/.secrets/<tool>.env`, gitignored, 0600, `KEY=value`) into the process that needs it. Use `set -a; . ~/.pi/agent/.secrets/<tool>.env; set +a` and run the tool in the same shell call, or parse it as dotenv for a child process. Check variable presence by name; never list `.secrets`, display or copy file contents, or put keys in command arguments, logs, or chat.
- File or key missing → stop and tell the user the path, the lines and where the key comes from; they create it in their own terminal. A key pasted into chat is exposed: do not use or repeat it — tell the user to rotate it.
- Model sign-in is the exception (Pi's `auth.json`/`models.json`). Non-secret settings are documented `PI_*` variables, never `.secrets`.
- Mechanics, extension loading, adopters: `docs/env-setup.md`.
