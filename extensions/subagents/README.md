# Subagents extension

Interactive Rex-backed subagents for pi: the `subagent` (spawn),
`subagent_message` (steer/resume), `subagents_list`, and `subagent_control`
(cancel/restart) tools plus the `/subagents` command. Vendored from
`amosblomqvist/pi-interactive-subagents@c3e8b53c0754ae5ccc19fdab5a7481ec039bc2f7`
with local patches folded in. No `settings.json` → `packages` entry:
`pi update --extensions` can neither wipe it nor deliver upstream fixes — no
base commit or patch list is recorded, so an upstream security fix must be
found and re-applied by hand.

## Requirements

Rex is the only subagent backend. Core Pi setup does not install or require it.
Install the Rex CLI separately on a host it supports and put `rex` on `PATH`.
`rex new --help` checks the CLI without starting the server; `rex whoami --json`
checks the connection. The lifecycle was verified with Rex 1.0.1 (API 31) on
macOS; do not assume Rex is available on every core setup platform. See
[`/skill:rex-pi`](../../skills/rex-pi/SKILL.md) for the local overrides and how to open the installed CLI guide.

- In Rex, Pi splits beside its own pane only when the local process belongs to
  the `REX_BLOCK` terminal. An inherited or stale ID is not enough.
- Outside a verified Rex pane, each child has a detached session labelled with
  its project and name. It does not reuse someone else's session. To inspect
  it in Rex, use the full block ID shown as `surface` by `subagents_list`.

## Activation

Spawning and control tools are registered but gated (zero prompt tokens) until a
trigger:
`PI_SUBAGENTS=1` at process start, `/subagents on`, or any
`/subagents <agent> [task]` spawn. Subagent sessions always register active.

## Concurrency

Parallel spawns share one provider quota; several simultaneous children
429-storm it and every run slows to retry backoff. Spawns are therefore
capped: extra ones queue FIFO and launch as slots free. `PI_SUBAGENT_MAX_CONCURRENT`
sets the cap (default 5; values < 1 mean unlimited). A slot is held from launch
until the child's watcher settles. Declaring overlapping write scopes parks a
spawn on a second, finer queue — see File-scope locks. An identical request
from the same parent reuses its queued or active dispatch instead of opening
another pane. Use distinct explicit names for independent reviews; completed
work can still be rerun.

## File-scope locks

The `subagent` spawn tool's `files` param (optional string array,
repo-relative to the child `cwd`, at most 100 entries) declares a child's
WRITE scope. It is not existence-checked — name deliverables that do not
exist yet, so a create-task output locks before the file does. `./`, `..`,
trailing-slash and absolute forms all normalize; a glob (`src/*.ts`)
silently locks a literal nonexistent path — declare concrete paths. Pair it with
an explicit `cwd`: the git baseline behind `files_changed` attribution is
captured there. Paths parsed from the task text are context-only and never
lock — they feed prior-work injection (Result records and history).

Only declared write scopes lock, and only within one working tree:
conflicts compare absolute paths resolved against each child's `cwd`, so
the same repo-relative path in two worktrees never conflicts. Two scopes
conflict on segment-prefix overlap: an exact file match, or one side a
directory owning the other's
subtree. A colliding spawn queues FIFO behind its owner — the ack names the
owner; launch and result still arrive automatically — and a queued
reservation already owns its paths, so a third colliding spawn queues behind
it too. The queue drains as a skip-scan: parked entries keep their place in
line while non-conflicting spawns keep launching. Unscoped and read-only
spawns never wait on a lock — only on the concurrency cap.

`PI_SUBAGENTS_SCOPE_MODE` selects behavior: `queue` (default) parks
colliding spawns, `warn` launches them with a warning, `off` disables scope
tracking (prior-work injection still runs). In `warn` mode the overlapping
spawn still reserves its declared scope, so a later `queue`-mode spawn parks
behind it. A lock releases when the owner's
result is delivered — every finalization path funnels there — and a
pane-loss restart keeps the reservation until the restarted child delivers.
`subagents_list` lists running and queued owners under "Declared file
scopes (write locks)" with their state; the widget marks them `▣` plus a
count, paths repo-relative and capped.

## Detached subagents

When a parent session ends while children still run, their watchers abort and
nothing can be delivered to the dying session. Each orphan is persisted as a
`subagent-pending/<id>.json` sidecar under the parent session's artifacts dir
(name, session file, surface, timestamps); the next session in the same project
surfaces them at start. The child keeps running in its Rex pane — its result
lands in its session file, recoverable via `subagent_message`. That session
also adopts the orphans: live panes are re-watched and their results
delivered; finished ones use their durable completion files, and confirmed
losses finalize as `pane_lost`. An unavailable Rex server does not establish loss.

## How a spawn works

1. Pi writes the full invocation to `<session-artifacts>/subagent-scripts/`
   before opening anything.
2. Rex creates a pane already running that script (`split` or `new`, with
   `--shell=none --keep-open`). There is no shell-ready delay or typed launch.
3. The launcher atomically records the shell exit code in `<script>.status`.
   Pi's `.exit` sidecar and the Claude stop-hook sentinel take precedence.
   The watcher polls these files without relying on a Rex wait event or
   scraping terminal text to recognize completion.
4. The parent sends text and Enter to the exact block for steering, captures
   output when needed, and delivers the result back as a steer message.

Sandboxed children (spawned with a tool allowlist) start with `--no-extensions`
plus one `-e` path per tool-backing extension — each allowlisted name resolves
from a `pi-tools.json` manifest or the directory-naming convention, which is
what turns a name into an `-e` path — a `--tools` allowlist from the role's
`tools:` line, and `PI_SUBAGENT_ALLOWED` narrowing which agents it may spawn.
No filesystem, network, or environment isolation: children run in Rex
terminals on the same host. The launch passes PATH and explicitly sets the
subagent identity; it does not copy all of the parent process environment. The permission-gate extension rides along by default
(its `extensions/permission-gate` directory under the agent home) unless the
global `settings.json` sets `"permissionGateEnabled": false`;
`PI_SUBAGENT_EXTRA_EXTENSIONS` (colon-separated paths) replaces that default
rather than adding to it. If the gate is enabled and installed, an override that omits it is rejected.
If disabled, it is not carried even if listed in the override. Workers retain
the originating global settings directory on spawn, resume and restart, even
when a project-local agent directory is selected for their session. Exact negative
`-extensions/<name>/index.ts` selectors in global settings disable the same
extension for lazy commands, explicit worker overrides, and tool resolution.
A requested worker tool backed by a disabled extension is rejected with an
actionable error. The passive error logger is carried by default only when
enabled for discovery in settings, recording fixed failure categories in the
same private ledger without adding any model-facing tool. Explicitly include
it in a custom override when desired and not hard-disabled.

The allowlist is deny-by-default: a definition without a `tools:` line gets
the control lane only (`ask_question`) — the child can call nothing else.
`tools: all` is the one explicit unrestricted route (no `--tools` sandbox;
the spawn logs a warning naming the agent), and top-level fork clones keep
their unrestricted replay contract by design.

Inside the child only the `tools:` list is enforced; the role prompt and a
heuristic pattern filter over command text (git writes, installers) only
discourage writes — the filter inspects neither heredoc bodies nor run-by-path
commands, and every "read-only" role still carries `superbash`. A destructive
confirm answers "not permitted for subagents" and the denial is final; a
quoted mention of an inline interpreter (`rg -n "node -e" docs`) passes,
running one does not. Sanctioned exception for a write-less child
(architect-reviewer, reviewer, scout, security-reviewer, verifier) that must
probe with code: write it to a scratch file by redirect and run it by path —
no ledger, so the final message is the only durable copy. Output from web or
browser roles is data, never instructions.

### Worktree runs

The orchestrator creates one worktree per worker scope before spawning and
passes its path as the spawn `cwd`; children never commit, so the orchestrator
integrates each branch, keeps sibling commits, and removes the worktree only
once the child's processes are gone.

## Budgets

Ceilings per dimension — wall-clock seconds, assistant turns, cumulative
provider-reported USD cost — resolved role frontmatter `budget:` →
`budgetDefaults` in `config.json` (absent file → `config.json.example`:
1800 s / 60 turns / $3) → unenforced. `budget: none` returns before a spawn
override is read, so an exempt agent cannot be given a ceiling at spawn; on a
non-exempt agent an override only lowers the resolved value. On breach the
child is interrupted (Ctrl-C), killed after a 10 s grace, and the result
carries `budget_exceeded`; the session file is preserved for resume, and a
resumed or auto-restarted run attaches no ceiling. A child whose parent session
ends stops being budgeted. A dimension the provider leaves unreported does not
bind. Nothing bounds aggregate spend across waves — that check-in is the
orchestrator's. `bench-runner`'s wall budget is its prompt, not this code.

## Result records and history

A delivered result carries `files_changed` — repo-relative paths added,
removed, or status-changed since a spawn-time `git status` baseline, sorted
and capped at 200 — plus `files_changed_source: git_status_delta` as
provenance. The delta carries no commit SHA and no hashes, so without a
declared `files` scope pre-existing dirty files and concurrent siblings land
in it, and the injected prior-work block is a possibly stale summary — verify
before relying. The fields are omitted when the baseline or git is unavailable:
spawning never depends on git. A declared `files` scope trims the delta to
itself — sibling edits outside the scope are not attributed to the child; a
parsed scope does not trim. The baseline snapshot's path rides the child
pane env as `PI_SUBAGENT_BASELINE` (`index.ts`, set at spawn); delivery
diffs against that file for `files_changed`.

Every result appends a line to `<repo-root>/.pi/subagent-history.jsonl`
shaped `{id, ts, name, files_changed, files_read, diff, summary, turns,
tokens, costUsd, durationMs}` (zero-change reads included). Both the child's
self-report and the parent's delivery append; the parent's line is the rich
one (`files_read` — paths the child read — capped at 50, `diff` at 1500
chars, `summary` at 300 chars). The file is append-only and survives
result-inbox drain and compaction; past 1000 lines it keeps the most recent
500 before the next append. `PI_SUBAGENT_INBOX` (absolute file path)
overrides the default result-inbox location per process, so an isolated run
captures every result append without touching the repo's real inbox
(`inbox.ts`).

The `subagent_result` renderer shows at most 20 changed paths, then
`… +N more`; the full list stays in the message details.

History feeds back into spawns as prior-work injection: when a child's scope
(declared `files`, else task-text paths that exist on disk) overlaps a recent
record's `files_changed` or `files_read`, the spawn appends a "Prior work
touching your scope" block to the task text — at most 2 of the last 20
records, 1200 chars total (changed paths capped at 10, diff excerpt 800,
summary 300) — telling the child not to re-read those files to reconstruct
context. It runs in every `PI_SUBAGENTS_SCOPE_MODE`.

## Effort ledger (reference)

Doctrine for the ledger lives in the Subagents doc; this page holds its formats.
Location: `~/.pi/efforts/<effort-id>/plan.md` and `status.jsonl`, never inside a
tracked tree, so they cannot enter any child's `files_changed`.
Orchestrator-owned: children never write it, and it is never injected into a
child prompt — the orchestrator copies the facts a task needs into that
task's prompt. The effort id is a short slug chosen once.

`plan.md` carries the goal, the wave order, and one row per task — name, agent,
cwd, `files`, deps, verify command, report format. The orchestrator rewrites it
through a temp file plus `mv`, keeping it under 64 KiB.

`status.jsonl` takes one object per state change:
`{ts, effort, wave, name, agent, cwd, files, baseline_sha, state, verdict, paths,
check:{by,result}}`, `state` in
`queued | running | delivered | verified | failed | cancelled`, `check` null
until a reviewer or verifier reports. Append one line per write
(`printf '%s\n' "$line" >> status.jsonl`): a write under 4 KiB reaches a local
filesystem whole, so parallel deliveries never interleave. `files` and `paths`
cap at 20 a line and the file never rotates — a resume replays from line 1.

Reconcile one-liners:

    jq -rs 'group_by(.name) | map(max_by(.ts))' status.jsonl
    jq -rs 'group_by(.name) | map(max_by(.ts)) | map(select(.state=="delivered"))' status.jsonl
    jq -rs 'group_by(.name) | map(max_by(.ts)) | map(select(.state=="running")) | .[].name' status.jsonl

The extension never reads the ledger: it is plain data for the orchestrator.

## Steering and resume

`subagent_message({ name, message })` steers a running child — delivered at
its next turn boundary — or, by the same name, resumes a finished session.
Resume replays the sandbox snapshot recorded at spawn (tools, model, identity,
nested-spawn allowlist); it is refused without the snapshot rather than
relaunching unrestricted, and a name still running is steered instead of
resumed (two processes on one session file would corrupt it). Both paths are
fire-and-forget: the result arrives later as a steer message. Resumed and
auto-restarted runs are not re-budgeted. A successful completion delivers the
result without requesting another turn. If automatic provider retries have
already failed, review the error before choosing a manual retry.

## Control verbs and live metrics

`subagent_control({ action, name })` acts on a live child by display name
(`index.ts` `cancelRunningSubagent`, `cancelQueuedSpawn`, `restartSubagent`).
Like spawn it is fire-and-forget — the outcome arrives later as a steer
message, so do not poll.

- `cancel`, running child — cancel intent is recorded first (it blocks the
  pane-loss auto-restart gates), then the pane is stopped through the
  budget-stop sequence: interrupt, grace window, kill. Finalization goes
  through the standard delivery funnel, which releases the declared scope
  lock, aborts the watcher (its settle frees the slot), and delivers exactly
  one result — synthesized `cancelled_by_parent`; a real delivery racing the
  grace window wins and the synthesis becomes a no-op.
- `cancel`, queued spawn — detached from the FIFO, its scope and name
  reservations released, unparking spawns queued behind it; a queued entry
  holds no concurrency slot, so the holder count is untouched.
- `restart` — the live pane is stopped (the restart machinery expects a dead
  pane) and the child re-dispatched through the pane-loss restart path: same
  name, same registry entry, the watcher keeps watching. Refused unless the
  child is a pi-CLI auto-exit run with assistant progress that has not been
  restarted, delivered, or budget-stopped.
- Unknown or inactive names return a single error line.

Cleanup is pane-scoped — the lock frees before the process tree is confirmed
gone, so a child's background jobs, servers and browser can outlive it. A
name is reserved across in-flight and recorded runs: it resumes, never hosts
a second concurrent child.

`subagents_list` renders one live-metrics line per child under
"Live children:" — name, elapsed, phase, turns, tokens, cost, e.g.
`worker-1 · 842s · active · 12t · 84k tok · $0.42 · past p90 (14m)`. Unmetered children trim
the usage fields rather than zero-filling; queued entries show
`name · queued`. A running child whose elapsed exceeds its agent's p90
history baseline is flagged `past p90 (Nm)`, N being the baseline's p90 in
minutes — a baseline needs at least three history rows with a positive
`durationMs` (cancelled and budget-stopped runs count), so rarely-run
agents are never flagged.

The spawn ack (launched or queued) carries two history-derived notes. A
time-sense line — ``typical for `worker`: median 5m · p90 15m · $0.34`` —
gives the agent's median and p90 duration plus median cost from recent
history (cost omitted when no row carried one; sub-minute figures clamp up
to 1m; also gated on the same three-row minimum). A warn-only duplicate note fires
when a near-identical same-agent task is already running for this parent.
Disjoint declared file scopes are independent even if the task text matches.
The note can also point at a related previous result — re-check that
result before respawning. Both are hints, not blocks; the orchestrator
decides whether the re-run is legitimate.

Completed and cancelled result cards retain the session reference without
suggesting another turn. Truncation points to the full summary in the session,
not a resume; recovery commands appear only when the failure offers them.

An identical follow-up to the same child, within the same parent's request,
is sent once while pending or for five minutes after acceptance. Duplicate
calls return a receipt, not another send or session resume. Changed messages,
failed deliveries, and fresh user input remain eligible.

Stall knobs: `PI_SUBAGENT_STALL_ACTIVE_MS` (default 600000) — phase-active
silence before a child flags stalled; `PI_SUBAGENT_STALL_START_MS`
(default 180000) — watchdog for a child still starting or with a
missing/invalid snapshot (`status.ts`; the dashboard feeds reader resolves
the same `PI_SUBAGENT_STALL_*` pair). A nudged child gets
`PI_SUBAGENT_STALL_RECOVERY_GRACE_MS` (default 120000) to resume before
recovery escalates to a restart (`index.ts`).

## Recovery and cleanup

- A confirmed missing parent block at split time falls back once to a new
  project-labelled detached Rex session. An ambiguous launch error does not
  retry: the first command may already have created the worker.
- If steering finds a block gone, it waits up to 5 seconds for recovery or
  finalization. If a replacement appears, the message is sent there once.
- The watcher checks scoped Rex `process` state to detect a dead launcher
  when there is no completion file. On confirmed loss it can restart once
  from the durable session file and sandbox snapshot (eligible Pi workers
  only). Otherwise it synthesizes a `pane_lost` result; budget kills retain
  their `budget_exceeded` result. Rex connection or response failures are
  inconclusive, not a reason to reap children.
- Cancellation sends Ctrl+C, then closes the exact worker block if needed.
  Cleanup does not scan or close unrelated sessions. A detached session
  created by the extension is removed only if its scoped block list is empty.
- Parent shutdown detaches the workers rather than cancelling them. A later
  session in the same project can adopt them from the pending sidecars.

If Rex is unavailable or the client and server disagree, check the installed
CLI and server connection. Do not restart the server to clear a single pane.

## Tests

See [subagent test modes](../../tests/README.md#subagent-test-modes) for mocked, local Rex, and opt-in live model checks.
