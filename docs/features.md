# Feature map

[README](../README.md) · [Benchmarks](benchmarks.md) · [Development](development.md)

A slash command can be registered without adding its tool definition to the initial model request.

| Feature | Availability | Entry point |
| --- | --- | --- |
| Superbash | Default model-facing tool in this checkout | [Run commands and recover clipped output](native/superbash.md) |
| pidx | Match-triggered history lookup or explicit activation | `/pidx on` · [session and cache index](native/pidx.md) |
| Context, recall, worktrees, lessons, and drafts | Operator commands, not model tools | `/context`, `/recall`, `/worktree`, `/web` · [extensions](../extensions/README.md) |
| Command discovery | Operator UI; choosing an example drafts it | `/commands` |
| Goals | Explicit command; update tool only while a goal runs | `/goal` · [status, pause, resume, clear](../extensions/README.md#persistent-goals) |
| Handoff | Operator command and configured cadence offer | `/handoff <objective>`; review the draft |
| Browser | Tool inactive until enabled | `/browser on`, `/browser pages` |
| Local media | Load the optional media extension before use | [Setup](native-tools.md) · `/media on` |
| Rex subagents | Optional; requires Rex and activation | `/subagents` · [scopes and budgets](subagents.md) |
| Permission gate | Opt-in; not an OS sandbox | [Configuration](../extensions/README.md#configuring-rules) |
| Pet | Hidden until requested; no model tool | `/pets`, `/pets widget`, `/pets show` |
| Dashboard | Separate local app | `npm run dashboard` · cost estimates, cache use, sessions, workers and health |
| Doctor and Docheck | Local verification CLIs | `pidoc`, `npm run doc:check` |
| Reusable scripts and shortcuts | Named local scripts, not a model-facing workflow selector | [Git checks, releases and skill validation](workflows.md) |
| Usage and error audits | Local scripts and optional error ledger | [Private aggregate audit](../scripts/pi-usage-audit/README.md) |
| Setup, upgrades and self-heal | Local tooling; self-heal is optional | [Development](development.md) |
| Auth, sessions, models and sync | Standard Pi behavior; private state stays local | [Machine-local state](machine-local.md) |

[Environment and dashboard settings](../extensions/README.md#setup-diagnostics-and-dashboard-environment)

## A real recovery example

The [local search replay](../benchmark/superbash-search-recovery.mjs)
compares a broad search followed by paging with a focused search. On
the one-match fixture, the broad route took two calls and returned 1,398
bytes; the focused route took one call and returned 33 bytes. Both found the
expected match. This is offline result text, not model token usage. For a
query that needs every match, page the saved output rather than dropping
matches to fit the preview.

## Skills

[All 35 skills, descriptions, and commands](skills.md). Load one by invoking `/skill:<name>`.

## Prompt templates

Templates can start a model turn. They are not offline CLI shortcuts.

- [`/commit-and-push`](../prompts/commit-and-push.md)
- [`/critical-thinking`](../prompts/critical-thinking.md)
- [`/harness-watch`](../prompts/harness-watch.md)
- [`/issue-orchestrator`](../prompts/issue-orchestrator.md)
- [`/issue`](../prompts/issue.md)
- [`/optimize-docs`](../prompts/optimize-docs.md)
- [`/pr-merge-assist`](../prompts/pr-merge-assist.md)
- [`/standup`](../prompts/standup.md)
- [`/ticket`](../prompts/ticket.md)
- [`/update-changelog`](../prompts/update-changelog.md)

## Agent roles

Rex role definitions, not extra model tools. See [subagents](subagents.md) for permissions and budgets.

- [`architect-reviewer`](../agents/architect-reviewer.md)
- [`auth-worker`](../agents/auth-worker.md)
- [`bench-runner`](../agents/bench-runner.md)
- [`build-diagnoser`](../agents/build-diagnoser.md)
- [`docs-optimizer`](../agents/docs-optimizer.md)
- [`frontend-engineer`](../agents/frontend-engineer.md)
- [`map-engineer`](../agents/map-engineer.md)
- [`pi-mechanic`](../agents/pi-mechanic.md)
- [`product-manager`](../agents/product-manager.md)
- [`researcher`](../agents/researcher.md)
- [`reviewer`](../agents/reviewer.md)
- [`rust-engineer`](../agents/rust-engineer.md)
- [`scout`](../agents/scout.md)
- [`security-reviewer`](../agents/security-reviewer.md)
- [`sentry-triage`](../agents/sentry-triage.md)
- [`session-auditor`](../agents/session-auditor.md)
- [`ui-verifier`](../agents/ui-verifier.md)
- [`verifier`](../agents/verifier.md)
- [`worker`](../agents/worker.md)
