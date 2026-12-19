# Machine-local state and sync

## Machine-local (gitignored, never synced)

| Path                      | Why                                                                               |
| ------------------------- | --------------------------------------------------------------------------------- |
| `auth.json`               | Secrets — copy once per machine                                                   |
| `bin/`                    | Platform binaries, rebuilt per machine                                            |
| `npm/`, `git/`            | pi-managed package stores, re-created on next install                             |
| `skills/**/node_modules/` | Per-skill deps — regenerable via `npm install` in the skill dir                   |
| `crashes.json`            | This machine’s crash records; kept locally, not tracked                            |
| `models-store.json`       | Provider model catalog (regenerable cache)                                        |
| `sessions/`               | **Session transcript** — live session history, one JSONL per session (see [Session directories](#session-directories)) |
| `audit-reports/`, `handoff/` | Dated audit artifacts and handoff drafts; reports name private projects        |
| `*.log`, `logs/`          | Debug logs only — no gate telemetry writer (that store was removed)               |
| `trust.json`             | Pi-owned project trust decisions. `settings.json` ships `defaultProjectTrust: ask`; keep remembered decisions intact. `--approve` and `--no-approve` override project trust for one run without changing the store. |

Everything else — `AGENTS.md`, `docs/`, `settings.json`, `models.json`, `skills/`, `extensions/`, `agents/`, `prompts/`, `tests/`, `rust-tools/` (workspace + lockfile), `.github/workflows/`, `package.json`, `CHANGELOG.md`, `LICENSE`, `.nvmrc` — is tracked in git and portable across OSes.

### Session directories

A **session transcript** is the JSONL log pi writes per session, at
`sessions/<cwd-slug>/<ISO-timestamp>_<session-uuid>.jsonl`. The directory slug is the
session's absolute cwd with `/` replaced by `-` and wrapped in `--` (e.g.
`--<user>-<proj>--`). Each line is one event: messages, tool calls with full params,
tool results.

Three different directories are named `sessions`. They are not interchangeable — only
the first is live:

| Path | Purpose | What is there |
| ---- | ------- | ------------- |
| `~/.pi/agent/sessions/` | **Live transcripts** — every run appends here; canonical source for audits | One JSONL per session in `<cwd-slug>/` dirs; newest is the current session. Gitignored (`/sessions/`) as per-machine data. |
| `~/.pi/backup/sessions/` | **Frozen snapshot** — a manual/one-off copy taken before a reset or migration; nothing writes to it now | Strictly older than the live set; holds transcripts the live dir lacks, so it can be the only copy of those. |
| `~/.pi/bench/sessions/` | **Historical benchmark transcripts**, not live sessions | One JSONL per run dir (`direct-r*`, `gate-on-r*`, `gate-block-r*`). The legacy runner is archived in Git; preserve these files if you need its raw evidence. |

**There is no `~/.pi/sessions/`.** The config root holds only `agent/`, `backup/`,
`bench/`, `efforts/`, and `node_modules/` — every transcript lives under one of the
three paths above. A note or memory that cites `~/.pi/sessions/` is wrong; do not look
there.

- The transcript is the superset of what the TUI renders; collapsed output is present
  in the file.
- It is the **agent** transcript, not the user's shell history — typed shell commands
  live in the shell's own history file, a different store.
- Query it through the [session-audit skill](../skills/session-audit/SKILL.md) (`pidx`
  for compact extracts); that skill forbids reading raw JSONL directly.

## Sync between machines

```sh
# Machine A (source of changes)
cd ~/.pi/agent && git add -A && git commit -m "harness: <what>" && git push

# Machine B
cd ~/.pi/agent && git pull
# fresh clone instead? sh scripts/setup.sh --install
```

`auth.json` (secrets) is copied manually **once per machine** via `scp` (or `/login` per provider). It is never in git. On key rotation, update it on each machine.
