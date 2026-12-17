---
owner: skills/harness-engineer/SKILL.md
---
# Configuring credentials

- An unset variable does not prove credentials are missing. Find the documented private config and ask to use that exact file before asking the user to export or recreate keys. Do not ask again if that access was already authorized. Permission to spend is not permission to read credentials.
- For Pi tool configs, use the documented `~/.pi/agent/.secrets/<tool>.env` file only, with mode `0600` and excluded from Git. Pass settings only to the process that needs them. Source a trusted shell config and run the tool in the same call, or parse it as dotenv for a child process. Check presence by name without printing values. Never enumerate secret files or copy values into commands, logs or chat.
- If a file or key is missing, tell the user where to configure it locally. If a key is pasted in chat, advise rotation and do not use or repeat it. Pi model sign-in uses Pi's own auth configuration; use documented `PI_*` variables for non-secret settings. Integrations are listed under *Credentials* below.

Mechanics: credentials per tool in the agent-home `.secrets` directory, non-secret configuration as `PI_*` variables, model sign-in left to Pi.

## Credentials: `~/.pi/agent/.secrets/<tool>.env`

Machine-local, gitignored (`.gitignore` has `.secrets/`), mode 0600, one `KEY=value` per line, created by the user outside Pi:

```sh
touch ~/.pi/agent/.secrets/firecrawl.env && chmod 600 ~/.pi/agent/.secrets/firecrawl.env
```

For Firecrawl, check for an installed `firecrawl` executable with `command -v firecrawl` before accessing credentials. If missing, stop and ask before acquiring `firecrawl-cli`: name the package, proposed registry/source and exact version. Install only the approved package/version, then recheck; don't load credentials during installation. An approved API fallback needs the same explicit credential-file approval as the CLI. Approval to install or use the API does not authorize access to the file.

Once credential-file access is explicitly approved, load per command in one shell process (every `pibash` call is a fresh shell), value never echoed:

```sh
firecrawl_bin=$(command -v firecrawl) || exit 1
set -a; . ~/.pi/agent/.secrets/firecrawl.env; set +a
"$firecrawl_bin" --status
```

An extension that spawns a child parses the `KEY=value` lines and merges them into the child's `env`; values never reach a tool result, log, error or thrown message. A tool's own key-writing or key-login command (`firecrawl env`, `firecrawl login -k`) is never run inside Pi.

Adopters: web-search (`firecrawl.env`), sentry triage (`sentry.env`), skill-evaluator (`skillevaluator.env`). A new tool documents its file name in its skill, never a value.

## Non-secret configuration: `PI_*`

Harness and extension settings that are not secrets are `PI_*` variables with a default in code, documented in `docs/native-tools.md` and verified by `npm run doc:check` (ENV-VARS). Third-party variables (`FIRECRAWL_API_KEY`, `SENTRY_AUTH_TOKEN`) are not `PI_*` and live only in `.secrets`.

## Exception: model sign-in

Pi manages provider credentials through `auth.json` and `models.json`; `.secrets` never holds them. Keys for an external tool — even an LLM provider that tool calls — are tool credentials (skill-evaluator is the example).
