---
owner: skills/harness-engineer/SKILL.md
---
# Configuring credentials

- An unset variable does not prove credentials are missing. Find the documented private config and ask to use that exact file before asking the user to export or recreate keys. Do not ask again if that access was already authorized. Permission to spend is not permission to read credentials.
- For Pi tool configs, use the documented `~/.pi/agent/.secrets/<tool>.env` file only, with mode `0600` and excluded from Git. Pass settings only to the process that needs them. Source a trusted shell config and run the tool in the same call, or parse it as dotenv for a child process. Check presence by name without printing values. Never enumerate secret files or copy values into commands, logs or chat.
- If a file or key is missing, tell the user where to configure it locally. If a key is pasted in chat, advise rotation and do not use or repeat it. Pi model sign-in uses Pi's own auth configuration; use documented `PI_*` variables for non-secret settings. See `docs/env-setup.md` for integrations.
