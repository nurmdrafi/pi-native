# Environment and credential setup

Mechanics behind `rules/env-setup.md`: credentials per tool in the agent-home `.secrets` directory, non-secret configuration as `PI_*` variables, model sign-in left to Pi.

## Credentials: `~/.pi/agent/.secrets/<tool>.env`

Machine-local, gitignored (`.gitignore` has `.secrets/`), mode 0600, one `KEY=value` per line, created by the user outside Pi:

```sh
touch ~/.pi/agent/.secrets/firecrawl.env && chmod 600 ~/.pi/agent/.secrets/firecrawl.env
```

Loaded per command in one shell process (every `pibash` call is a fresh shell), value never echoed:

```sh
set -a; . ~/.pi/agent/.secrets/firecrawl.env; set +a
npx -y firecrawl-cli@latest --status
```

An extension that spawns a child parses the `KEY=value` lines and merges them into the child's `env`; values never reach a tool result, log, error or thrown message. A tool's own key-writing or key-login command (`firecrawl env`, `firecrawl login -k`) is never run inside Pi.

Adopters: web-search (`firecrawl.env`), sentry triage (`sentry.env`), skill-evaluator (`skillevaluator.env`). A new tool documents its file name in its skill, never a value.

## Non-secret configuration: `PI_*`

Harness and extension settings that are not secrets are `PI_*` variables with a default in code, documented in `docs/native-tools.md` and verified by `npm run doc:check` (ENV-VARS). Third-party variables (`FIRECRAWL_API_KEY`, `SENTRY_AUTH_TOKEN`) are not `PI_*` and live only in `.secrets`.

## Exception: model sign-in

Pi manages provider credentials through `auth.json` and `models.json`; `.secrets` never holds them. Keys for an external tool — even an LLM provider that tool calls — are tool credentials (skill-evaluator is the example).
