# Pi Native

<img src="docs/assets/pi-native-mark.svg" alt="Pi Native gear and pi mark" width="96">

[![stars](https://img.shields.io/github/stars/nurmdrafi/pi-native?label=stars&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/nurmdrafi/pi-native/ci.yml?label=CI&logo=githubactions&logoColor=2088FF&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/nurmdrafi/pi-native?logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/releases)
[![tests](https://img.shields.io/badge/tests-6822-08872B?logo=github&logoColor=ffffff&labelColor=101411&style=flat-square)](tests/)
[![last commit](https://img.shields.io/github/last-commit/nurmdrafi/pi-native?label=last%20commit&logo=github&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/commits)
[![license](https://img.shields.io/badge/license-MIT-3DA639?logo=opensourceinitiative&logoColor=3DA639&labelColor=24292f&style=flat-square)](LICENSE)
[<img src="https://pi.dev/favicon.svg" alt="Pi" height="20"> Pi coding agent](https://pi.dev/)
[![node](https://img.shields.io/badge/node-%E2%A5%BC%2022.19%20%C2%B7%20.nvmrc%2024-5FA04E?logo=nodedotjs&logoColor=5FA04E&labelColor=24292f&style=flat-square)](#quick-start)
[![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=ffffff&labelColor=24292f&style=flat-square)](rules/portability.md)
[![Linux](https://img.shields.io/badge/Linux-FCC624?logo=linux&logoColor=FCC624&labelColor=24292f&style=flat-square)](rules/portability.md)
[![rust](https://img.shields.io/badge/rust-default-000000?logo=rust&logoColor=ffffff&labelColor=24292f&style=flat-square)](#quick-start)
[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/nurmdrafi/badge.svg)](https://hub.xerj.org/contributors/nurmdrafi)
[![Rex](https://img.shields.io/badge/Rex-optional-555?labelColor=24292f&style=flat-square)](docs/subagents.md)
[![contributors](https://img.shields.io/github/contributors/nurmdrafi/pi-native?style=flat-square)](https://github.com/nurmdrafi/pi-native/graphs/contributors)
[![skills](https://img.shields.io/badge/skills-manual-555?labelColor=24292f&style=flat-square)](docs/skills.md)
![Harness engineering: Codex](docs/assets/codex-harness-badge.svg)
[![issues](https://img.shields.io/github/issues/nurmdrafi/pi-native?label=issues&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/issues)
[![extensions](https://img.shields.io/badge/extensions-TypeScript-3178C6?logo=typescript&logoColor=ffffff&labelColor=24292f&style=flat-square)](extensions/README.md)

**English** · [বাংলা](docs/i18n/README.bn.md) · [简体中文](docs/i18n/README.zh-CN.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Français](docs/i18n/README.fr.md) · [Español](docs/i18n/README.es.md)

The CI and release badges refer to the repository's default branch and latest
published release, respectively. The test badge shows the count recorded in
[the test badge data](.github/badges/tests.json).

**Keep Pi. Send less build and test output to the model.** Pi Native runs on
the official [Pi coding agent](https://github.com/earendil-works/pi) and keeps
its sessions, providers, and skills. Superbash returns a short preview and the
exit status; when it saves the full output, you can recover missing lines by
reference instead of rerunning the command.

In an [offline search fixture](#first-task), Superbash returned about 800
bytes from a 3,148-byte result while retaining the full output for recovery.

<a href="#quick-start"><picture>
  <source media="(max-width: 600px)" srcset="docs/assets/benchmarks/benchmark-intro-mobile.svg">
  <img src="docs/assets/benchmarks/benchmark-intro.svg" width="680" alt="Try Pi Native: fresh setup and existing Pi installations. In one matched run: 30.5% fewer uncached input tokens, 12.5% lower estimated cost per pass, and 12.72 s vs 13.14 s observed median time.">
</picture></a>

In the matched GPT-6-Luna Low run against [Microsoft FreeHand](https://github.com/microsoft/FreeHand), both passed
24/24. Pi Native used more total input and output tokens, and the run did not
establish a speed lead. [See the chart and conditions](#benchmarks).



[Quick start](#quick-start) · [Features](#features) · [Benchmarks](#benchmarks) · [Architecture](#architecture) · [Reference](#reference)

## <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> Quick start

Choose the fresh checkout instructions if you are new to Pi Native. If you
already use Pi, review the existing installation instructions before changing
your profile. Both paths include a way to check Superbash before signing in.

### <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> Fresh checkout

**Start here if `~/.pi/agent` does not exist.** On macOS or Linux, copy the
block below to fetch a pinned [public Superbash preview](https://github.com/nurmdrafi/pi-native/commit/d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf)
and check prerequisites. It stops if that directory already exists. This
preview predates persistent goals; for a tagged release, use [its own README](https://github.com/nurmdrafi/pi-native/releases/latest).
You need Git and a macOS or Linux host to fetch it. The build needs Node, Rust,
C build tools and Pi, as detailed in the prerequisite check below.
The feature descriptions below describe this README's checkout. The pinned
preview may lack later features and fixtures, including persistent goals and
the search recovery fixture.
If Git cannot fetch the pinned commit, stop and check its availability before
choosing another revision. A different revision may have different features.

```sh
destination="$HOME/.pi/agent"
test ! -e "$destination" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$destination" &&
  git -C "$destination" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$destination/scripts/setup.sh" --check
```

Build the preview after the prerequisite check. Use `--install` only if you
want setup to provision missing prerequisites; it can ask for sudo. Both
forms download npm dependencies and can build checkout-local `rg` and `fd`.
Even plain setup may use a package manager for missing `gh` or `jq`.

```sh
cd "$HOME/.pi/agent"
sh scripts/setup.sh
# To provision missing prerequisites instead: sh scripts/setup.sh --install
```

After setup succeeds, check the installation:

```sh
export PATH="$HOME/.pi/agent/bin:$PATH"
pidoc
```

Expect zero **FAIL** rows from `pidoc`. Then run `pi` from your project
directory. Use `/login` if you need to sign in and `/model` to choose a model.
To keep `pidoc` available in new shells, add the PATH export to your shell startup file.
If setup or `pidoc` reports a failure, read the failing row and consult the
[setup and development guide](docs/development.md#requirements) before continuing.

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> Existing Pi installation

**Try it without replacing your profile (local macOS prototype).** In a built
Pi Native checkout that contains the prototype, with Node and the Pi SDK
dependencies already available:

```sh
sh scripts/try-pi-native.sh
```

A pass means the temporary profile loaded Superbash and verified one scripted
tool turn with networking denied. The prototype does not copy your credentials,
edit your Pi configuration, install packages, or contact a model provider. It
cleans up the temporary profile when it exits. This is not included in the pinned
public preview and is not a clean machine installation or a release installer.

For an existing Pi Native checkout, inspect `git status` and the revision
before updating through your normal Git process. For a plain Pi installation,
keep a private backup and review the settings, instructions, extensions and
collections in a separate checkout before reconciling them. Setup builds in
the checkout containing the script. Existing sessions and authentication remain
in Pi's local storage. See [machine-local state](docs/machine-local.md).

To inspect the same public preview without changing your Pi directory, choose
an unused path and run the following. It checks prerequisites and does not
activate the preview or merge it into your existing configuration.

```sh
preview="$HOME/pi-native-preview"
test ! -e "$preview" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$preview" &&
  git -C "$preview" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$preview/scripts/setup.sh" --check
```

Review the preview's settings and extensions alongside your own before making
any changes. There is no automatic migration command in this guide.

To build that separate checkout, run `sh "$preview/scripts/setup.sh"` after
reviewing the installation effects above. Setup can use a system package
manager even without `--install`. Once its dependencies and native binary are
built, check startup without using your existing Pi configuration or signing in:

```sh
mkdir -p "$preview/home" "$preview/project"
cd "$preview/project" &&
  printf '%s\n' '{"type":"get_state"}' | \
    HOME="$preview/home" PI_CODING_AGENT_DIR="$preview" PI_OFFLINE=1 \
    pi --agent-dir "$preview" --offline --no-session --mode rpc --no-approve
```

A successful response contains `"command":"get_state"` and `"success":true`.
A warning that no model is available is expected with an empty home. This
offline check was run with the installed Pi host and existing local dependencies
and Superbash binary. The four native binaries also built offline from the
pinned source using a copied Cargo cache. A direct call through the freshly
built Superbash returned the expected text and exit status. These checks do
not verify a clean dependency installation or an authenticated first task. To use a provider in the separate
preview, start Pi from your project with the preview directory selected:

```sh
preview="$HOME/pi-native-preview"
pi --agent-dir "$preview"
```

Use `/login` and `/model` in that session. Its authentication and default
session storage are separate from your existing Pi directory. Pi may still
discover user-level skills and trusted project resources. This interactive
path opened offline with the same reused dependencies and no configured model.
It has not been verified end to end with a provider.

`--check` reports prerequisites without changing the machine. `--install` can
install missing system prerequisites, use package managers and request sudo.
macOS needs working Command Line Tools. Linux needs a C compiler, linker and
make. Node 22.19 or newer, npm, Rust 1.88 or newer, Git, curl and a resolvable
Pi host are required. Setup builds Superbash, pidx and Docheck and links the
host Pi packages. It uses a suitable `rg` with PCRE2 and `fd` or provisions
checkout-local copies. See [setup and development](docs/development.md#requirements)
for platform details.

Use `/login` for your provider and `/model` to select a configured model.
The checked-in settings select `zai/glm-5.3` with medium thinking. Choose a
provider available to your account. Keep credentials in Pi's local auth store.
Project trust defaults to asking. Review a project's instructions before trusting
it. Pi supports `--approve` and `--no-approve` for a single launch.

For example, the isolated preview prerequisite check ended with the following output.

```text
== optional: Rex is unavailable on this host (needed only for subagents)
== setup prerequisites ready
```

Persist the PATH export in `~/.zshenv` or `~/.bashrc` if needed. A healthy
`pidoc` run reports zero FAIL rows. Check warnings for PCRE2, shell PATH and
optional Rex support before debugging a missing command.

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> First task

**Check Superbash before signing in.** From whichever Pi Native checkout you
built, run:

```sh
./bin/superbash --command 'printf "%s\n" pi-native-ready' --timeout 5
```

Look for `pi-native-ready` in the JSON result and check that `"exit_code":0`.
This confirms that the native shell tool ran. It makes no provider call and
does not confirm that a model can use the tool. If the binary is missing, finish
the build for that checkout before continuing.

**Try it with Pi.** In a project you trust with a known test command, start
`pi` for the configuration you chose, then try this prompt:

> Run the project's smallest relevant test. Report the command and exit status,
> and, if it fails, the first failing file and line. Don’t edit anything.

A useful response names the test and reports its exit status. A passing test
has no failing file to report. If no relevant test is available, ask the agent
to say so rather than inventing a result.

If a command produces more output than the preview can show, use the saved
output reference to recover the missing lines without rerunning the test.

In a checkout that contains it, the [search recovery fixture](benchmark/superbash-search-recovery.mjs)
checks this path without a model. It is not included in the pinned preview.

```sh
node benchmark/superbash-search-recovery.mjs
```

In this fixture, narrowing the search to a known file gives the same
one-match answer in one call instead of two. The excerpt reports returned
bytes, not provider tokens:

```json
{
  "focusedCase": {
    "broadThenPageBytes": 1398,
    "focusedBytes": 33,
    "broadThenPageCalls": 2,
    "focusedCalls": 1
  }
}
```

A focused search works when the file is known. When the task requires every
match, page the saved output. The fixture checks complete recovery and preserves
nonzero exit status for an incomplete search.

## <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> Features

Builds and tests can produce pages of output even when the useful failure is a
few lines. For example, ask Pi to run the test nearest your changes and report
the first failure. Superbash runs the command once, returns a bounded result,
and can save the full output locally for follow-up. This keeps the evidence
available without sending the entire log into the conversation at once.
Session search, browser tools and Rex workers can be loaded when needed.

### <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> Available tools

Superbash is the default model-facing tool. Other tools can be activated during
a session. Commands may be available in the terminal before their tool schemas
enter the model context.

This checkout selects SSE transport and disables automatic compaction in
`settings.json`. Review those defaults for your provider and long sessions.

[Shell and permissions](#shell-and-permissions) · [History, goals and handoff](#history-goals-and-handoff) ·
[Browser and media](#browser-and-media) · [Rex workers](#rex-workers) ·
[Command discovery](#commands-and-session-ui) · [Pets](#desktop-pet-controls) ·
[Dashboard](#dashboard-and-private-usage)

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Shell and permissions

Superbash starts a Rust worker on first use and reuses it while it is alive.
The worker drains stdout and stderr concurrently. Large results can be saved
locally with a compact preview. A lost reply after submission needs inspection
of the command's effects before any retry. Timeouts and cancellation target
the shell process group. See the [execution guide](docs/native/superbash.md).

Enable the [permission gate](extensions/README.md#configuring-rules) with
`/extension on permission-gate`, then inspect its rules with `/permissions`.
It checks Pi tool calls and can ask for confirmation before destructive
operations. It does not provide an OS sandbox.

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> History, goals and handoff

A matching history request can activate pidx for that turn. Use `/pidx on` to
keep it available, `/pidx status` to check its mode, and `/pidx off` to
disable automatic lookup. It queries local session logs and can save large
extracts to a file instead of inlining them. See [pidx](docs/native/pidx.md)
for the data scopes and output format.

`/goal set <objective>` records a goal on the session branch. `/goal` opens the
interactive menu. Status shows progress, recorded usage and incomplete totals.
Continuation can make additional provider calls. Pause with `/goal pause` and
resume with `/goal resume`. `/goal clear` removes the goal from the current
branch. Aborts and provider errors can pause continuation for review.

In interactive mode, `/handoff <goal>` uses the selected model to draft a
context transfer. Review and edit it before opening the new session. The
extension can offer a handoff once per session at the configured turn limit.
The draft can include project context. See [extension behavior](extensions/README.md#persistent-goals).

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> Browser and media

For Chrome, enable remote debugging at `chrome://inspect/#remote-debugging`.
Open Chrome normally and approve the connection when prompted. Then use
`/browser on` and `/browser pages`. Select a tab, then confirm the grant
when prompted, or use `/browser grant <id>` to choose it by ID. Selecting a
tab alone does not grant access. `/browser pause` stops new calls, and `/browser off` releases the bridge
while leaving tabs open. The bridge can access signed-in content in granted
tabs. See the [browser runbook](extensions/chrome-devtools-mcp/SETUP.md).

For an app already running on loopback, `/browser verify http://localhost:3000`
checks desktop and mobile views using the project's installed Playwright and
Chromium with `routeWebSocket` support (1.48+). `/browser evidence http://localhost:3000` saves local artifacts.

`/media on` loads the local image viewer on demand; `/media off` hides its
model-facing tool. The standalone [media preview](docs/development.md#local-media-previews)
combines existing images without starting Pi.

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Rex workers

Install Rex separately on a supported host and check `rex new --help`.
`/subagents <agent> <task>` activates spawning for the session. Name the
files or directories each worker may modify. Overlapping scopes queue and
disjoint scopes can run together. Use `/workers` to inspect outcomes and
`/subagents off` to hide the tools after the last follow-up.

Role budgets can limit elapsed time, turns and reported cost. The shipped
reviewer and many other roles declare `budget: none`. Check the role before
spawning. Unreported usage cannot enforce a cost ceiling. A resumed worker
does not retain its original ceiling. Aggregate spend across workers remains
the parent session's responsibility.
Resumed runs and children whose parent ends have additional limits described
in the [Rex guide](extensions/subagents/README.md#budgets). Review the
[orchestration rules](docs/subagent-orchestration.md) before delegating writes.

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Commands and session UI

Use `/extension list` to discover optional extensions and `/extension on NAME`
to load one for the current session. Availability of commands does not mean
their model-facing tool is active.

`/commands` searches installed commands and drafts a selected example in the
composer. Review the draft before submitting. `/context` lists loaded
instructions, `/recall` selects a committed project lesson, and
`/worktree list` shows local Git worktrees. `/web` prepares a search draft.
The read-only reports support
arrow keys, Page Up and Page Down, mouse scrolling, **C** to copy and **Esc**
to close. Browser tab selection and capture have their own confirmation steps.

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> Desktop pet controls

`/pets` opens the companion picker. `/pets NAME` selects one directly.
Use `/pets show` to open the desktop companion. On macOS it can be dragged
without taking terminal focus.
Left-click pets it and right-click feeds it. The same actions are available
through `/pets pet` and `/pets feed`. Use `/pets overlay` to pin it near Rex,
`/pets detach` to release it, `/pets widget` for the terminal version and
`/pets off` to close it. Desktop mode needs Swift command-line tools.
See the [pet guide](extensions/pet/README.md).

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Dashboard and private usage

Build the dashboard once with `npm run dashboard:build`, then run
`npm run dashboard` and open `http://127.0.0.1:8787`. It reads local session
logs and uses pidx for completed sessions. The server binds to loopback.
Views cover sessions, live activity, workers and gate information. Usage
and USD costs depend on the data recorded by the provider.

Reports can contain project paths and session details. To change the dashboard
port, log directory or cost alert, see [environment settings](#configuration-and-refresh).
For a local failure ledger, run `/extension on tool-errors`. It records
categories and optional exit codes in `.cache/errors/`, without raw tool or
provider payloads. It only records failures observed after it is enabled.
For an aggregate of fresh sessions through the current time, run:

```sh
END="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 scripts/pi-usage-audit/audit.py --end "$END" --fresh-only --summary-json
```

See the [usage audit guide](scripts/pi-usage-audit/README.md) for window
selection and private output handling. Do not publish raw transcripts or
credentials with reports.

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Skills & subagents

Use a skill like `/skill:code-reviewer` or `/skill:systematic-debugging` for a
specific task. The [skill index](docs/skills.md) lists their purposes.
Pick a [Rex role](docs/features.md#agent-roles), for example
`/subagents reviewer review the staged changes`, and give it a file scope.
Available roles include the following. Each can require its own tools or credentials.

- Review and verification — `reviewer` checks correctness,
  `architect-reviewer` checks structure, `security-reviewer` checks trust
  boundaries, `verifier` checks acceptance criteria, and `ui-verifier`
  checks a running UI in Chrome.
- Implementation — `worker` handles general changes, `frontend-engineer`
  handles frontend work, `auth-worker` handles authentication,
  `map-engineer` handles maps, and `rust-engineer` handles Rust.
- Investigation — `scout` maps code, `build-diagnoser` diagnoses build
  failures, `researcher` searches the web, `sentry-triage` investigates Sentry,
  and `session-auditor` analyzes session history.
- Planning and maintenance — `product-manager` develops briefs,
  `docs-optimizer` reviews instructions and documentation, `bench-runner`
  runs evaluations, and `pi-mechanic` works on the harness.

For reusable prompts such as `/standup`, `/optimize-docs` and
`/update-changelog`, see the [prompt index](docs/features.md#prompt-templates).
Templates can start a model turn.

Skills provide task-specific instructions when explicitly invoked, so their
bodies need not be loaded for every session. Try `/skill:systematic-debugging`
to investigate a failure, `/skill:archify` for a diagram, or
`/skill:documentation-writer` for developer documentation. Some skills require
additional tools or credentials. Browse the [full skill catalog](docs/skills.md)
for the complete list and prerequisites.

Prompt templates start model turns. `/critical-thinking` diagnoses a problem,
`/optimize-docs` reviews documentation, `/standup` summarizes commits,
`/ticket` drafts a product ticket, and `/update-changelog` updates a changelog.
`/issue` works on issues, `/issue-orchestrator` coordinates issues and workers,
and `/harness-watch` examines harness feedback. `/commit-and-push` and
`/pr-merge-assist` request Git or GitHub actions. Review a template and its
proposed actions before accepting any external or Git operation.

## <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Benchmarks

On a 36 MB synthetic log, Superbash’s rolling-tail update reduced median CPU
time by 15.8% in nine paired trials. Full output remained recoverable.
[See the workload and limits](benchmark/runs/superbash-rolling-tail.md).

The resource charts use scripted runs. The matched coding run below measures task outcomes, time, and estimated model cost.

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Resource use across 12 published harnesses and Pi Native

[KonghaYao's resource benchmark](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results)
uses a local scripted provider and process-tree sampling. Its published rows
include several batches and hosts. The snapshot below was retrieved December 19,
2026. It preserves reported memory units and identifies our separate evidence. The published Pi row is
stock Pi. None of these resource rows was tested head-to-head with Pi Native
under the published conditions.
The project's [live chart](https://konghayao.github.io/harness-perf-benchmark/)
uses a different generated dataset, so its roster and values can differ from
the README snapshot reproduced here.

<details>
<summary>Resource results: versions, CU, CPU and RSS (lowest CU first)</summary>

| Harness | Version | CU | CPU mean / peak | RSS mean / peak |
| --- | --- | ---: | ---: | ---: |
| [ccode](https://github.com/MoyaMryia/ccode) † | c8fb352 | 0.114 | 47.2% / 99.0% | 3.8 / 4.4 |
| [Pi](https://github.com/earendil-works/pi) | 0.85.1 | 1.271 | 65.5% / 128.8% | 186.2 / 234.4 |
| [Codex CLI](https://github.com/openai/codex) | 0.155.1 | 1.383 | 10.5% / 26.0% | 123.4 / 163.7 |
| [Pi Native ‡](benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md) | SDK replay | 2.032 | — / 169.0% | — / 224.8 MiB |
| [peri](https://github.com/KonghaYao/peri) | 3.17.0 | 2.102 | 32.6% / 43.7% | 54.7 / 71.7 |
| [Grok Build](https://x.ai/build) † | 1.0.41 | 2.357 | 26.9% / 63.8% | 96.7 / 102.6 |
| [Claude Code](https://github.com/anthropics/claude-code) | 2.1.277 | 2.828 | 71.8% / 122.4% | 310.9 / 351.0 |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | 0.1.5-rc.2 | 3.101 | 46.3% / 128.0% | 185.6 / 231.2 |
| [Cline](https://github.com/cline/cline) † | 3.0.62 | 3.397 | 23.3% / 138.4% | 443.5 / 706.1 |
| [Kimi Code](https://www.kimi.com/code) † | 2.0.0 | 4.364 | 63.5% / 176.8% | 491.9 / 603.6 |
| [Antigravity CLI](https://antigravity.google/) † | 1.2.7 | 4.593 | 173.4% / 213.0% | 208.6 / 225.1 |
| [OpenCode v2](https://github.com/anomalyco/opencode) † | 2.0.10 | 9.595 | 48.6% / 105.2% | 576.1 / 849.6 |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) † | 0.21.3 | 10.706 | 73.1% / 131.8% | 147.3 / 201.1 |
| [MiniMax Code](https://github.com/MiniMax-AI/minimax-code) | 0.4.12 | 31.995 | 98.1% / 177.8% | 617.6 / 892.0 |

</details>

<picture>
  <source media="(max-width: 600px)" srcset="docs/assets/benchmarks/resource-cohorts-mobile.svg">
  <img src="docs/assets/benchmarks/resource-cohorts.svg" width="900" alt="Whole-run score, peak CPU and peak RSS, each sorted from lowest to highest. Teal marks the separate Pi Native local replay. The measurements are not a head-to-head ranking.">
</picture>

[Open the narrow-screen chart](docs/assets/benchmarks/resource-cohorts-mobile.svg)

The source reports three serial 100-turn scripted runs with about 4 KB per
response. CPU is per core and RSS includes the process tree. CU is its beta
combined CPU and memory integral. † marks separate batches or hosts. The
ccode CPU peak is a sampling artifact. The published table labels RSS in MB.
The local replay reports MiB. The chart displays the reported values without
converting units. ‡ Each chart sorts the displayed values from lowest
to highest. Teal marks a separate local run, not a head-to-head result.

Our separate [Pi Native SDK replay](benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md)
passed **300/300** scripted responses across three 100-turn trials. Median
results: **5.505 s** wall time, **169.0%** sampled peak CPU (one core = 100%),
**224.8 MiB** peak RSS, and **2.032 sampled raw CU**. Local raw CU adds sampled
core-seconds to integrated RSS in GiB-seconds without calibration. The host,
workload, and sampling method differ from the published benchmark; these are
local measurements, not a leaderboard rank.

The published report lists OpenCode v1, [Qwen Code](https://github.com/QwenLM/qwen-code) and [GitHub Copilot CLI](https://github.com/github/copilot-cli) as
integrations but gives them no resource result in this table.
There is no matched result here for [nwyin/pi-freehand](https://github.com/nwyin/pi-freehand) or [Pi-Bolt](https://github.com/opensec-git/Pi-Bolt).

For more approaches to coding agents, see [Aider](https://github.com/Aider-AI/aider)
and [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent). These links
do not imply a matched Pi Native benchmark.

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Matched coding run: Pi Native, FreeHand and Codex CLI

The December 18 matched coding run used GPT-6-Luna at low effort, with 24 trials
per harness listed below. All passed their independent checks with zero
detected scope violations. The Pi Native arm used an earlier configuration;
its exact commit was not recorded.

<picture>
  <source media="(max-width: 600px)" srcset="docs/assets/benchmarks/harness-benchmark-mobile.svg">
  <img src="docs/assets/benchmarks/harness-benchmark.svg" width="768" alt="Matched live benchmark: all three harnesses passed 24 of 24. Pi Native used fewer uncached input tokens and had lower estimated cost per pass than Microsoft FreeHand, but used more total input. The median times did not establish a speed lead.">
</picture>

All three tied on passes. Pi Native had the lowest estimated cost per pass
and the lowest observed median in this sample. The observed timing order alone
does not establish a repeatable speed advantage.

The median difference between Pi Native and Microsoft FreeHand was 0.418 s.
The task-cluster interval ran from −1.258 to +1.629 s.
Codex's estimate uses the upper bound because its cache writes were not
reported separately. Prices are API-equivalent estimates, not actual bills.

The **30.5%** reduction was in uncached input only. Pi Native used
**6.8% more total input** and **7.2% more output** than Microsoft FreeHand.

See the [matched run report](benchmark/runs/freehand-vs-pi-compact-2026-12-18.md)
for trial details and uncertainty, the [benchmark guide](docs/benchmarks.md)
for other runs, and the [evidence archive](docs/historical-evidence.md) for
older comparisons.

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Search recovery fixture

Both routes find the same match. When the target file is already known, a
focused search avoids the extra page read. The chart shows returned bytes,
not provider tokens or a comparison with RTK.

<picture>
  <source media="(max-width: 600px)" srcset="docs/assets/benchmarks/search-recovery-mobile.svg">
  <img src="docs/assets/benchmarks/search-recovery.svg" width="680" alt="Broad search plus paging returned 1,398 bytes in two calls. Focused search returned 33 bytes in one call for the same match.">
</picture>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> What the measurements support

| Claim | Evidence |
| --- | --- |
| Same pass rate as Microsoft FreeHand | 24/24 in each arm of one matched run. |
| Lower estimated cost per pass and fewer uncached tokens | 12.5% and 30.5% lower, respectively; total input and output were higher. |
| Faster than Microsoft FreeHand | Not established; the timing interval includes zero. |
| Lower resource use than stock Pi or equivalence to RTK | Not established; no matched stock Pi or command-by-command RTK run is shown here. |

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Local checks and published resource measurements

The [Superbash runner comparison](benchmark/runs/superbash-runner-ab-2026-12-19.json)
uses five alternating trials per version on macOS ARM64. The baseline is
`5b5e249` and the comparison includes the runner and compression changes. Values
are medians.

| Local workload | Total CPU, before → after | Sampled root peak CPU, before → after |
| --- | --- | --- |
| Quiet shell | 11.218 → 7.292 ms | 14.11% → 17.26% |
| 20 output bursts | 74.981 → 53.888 ms | 24.45% → 21.32% |

Total CPU includes reaped child processes. The root peak uses 10 ms samples,
so short spikes can be missed. Quiet total CPU fell 35.0%, while its sampled
peak rose. Active total CPU fell 28.1%. Results vary with host load. The [benchmark script](benchmark/superbash-runner-ab.py) accepts
baseline and updated release binaries. Tool guidance fell from 806 to 779
characters, or 202 to 195 tokens using Pi's character-based estimate. These
local trials did not measure provider input, output, cost or coding pass rate.

A [ten-trial repeat](benchmark/runs/superbash-runner-repeat-2026-12-19.json)
found quiet CPU 20.920 → 13.433 ms and active CPU 99.242 → 73.232 ms.
Sampled peak CPU fell in both workloads in that repeat, while the five-trial
quiet peak above rose. These short-window peaks vary with host load.

An additional [shell lookup comparison](benchmark/runs/superbash-shell-lookup-ab-2026-12-19.json)
measured 177.730 → 176.324 ms CPU per 100 launches after skipping an
unneeded PATH scan. The 0.8% difference is small and may reflect noise.
Use `--launches 100` with the script to repeat this comparison.

The [output fixtures](benchmark/runs/superbash-output-fixture-2026-12-19.json)
use `--output-fixture`. A successful run of 300 identical progress lines
returned a 132-byte preview versus 682 bytes before, an 80.6% reduction.
Both versions recovered all 4,500 raw bytes. `seq 1 5000` remained at a
242-byte preview. Structured output remained unchanged for both fixtures.

For an 18,432,000-byte repeated-output spill, the
[streaming comparison](benchmark/runs/superbash-streaming-ab-2026-12-19.json)
measured 117.848 → 95.872 ms median CPU across five trials against `5b5e249`.
The sampled Superbash peak RSS was 2.70 → 2.62 MiB.
Both versions recovered the exact output. Repeat with `--large-output-fixture`.
CPU includes child processes and the 10 ms RSS samples can miss peaks.

The [Pi tool-response comparison](benchmark/runs/superbash-model-output-ab-2026-12-19.json)
also checks the actual extension response. For 300 identical progress lines,
normalized text fell from 631 to 70 bytes, or 158 to 18 estimated tokens.
Recovery paths are replaced with `<recovery>` for comparison. `seq 1 5000`
remained at 46 estimated tokens. Run `node benchmark/superbash-model-output-ab.mjs`
with baseline and updated binary paths to repeat the check. Pi's estimate uses
characters divided by four and does not measure provider token usage.

The [offline regression comparison](benchmark/runs/superbash-regression-ab-2026-12-19.json)
also matched baseline search recovery, resource expansion, Node failure details
and TypeScript diagnostics. The Node and TypeScript preview benchmarks accept
`--non-regression` with baseline and updated binary paths to check retained
diagnostics. These checks do not establish unchanged live coding pass rates or
provider costs. Sampled quiet peak CPU increased in the runner comparison above.

The [hairline skill recheck](benchmark/runs/superbash-global-skill-recheck-2026-12-19.json)
compares rendered Pi prefixes in isolated homes. Default tools produced the same
1,055 estimated tokens with the skill enabled or disabled. With `read` enabled,
disabling the skill reduced the prefix from 1,456 to 1,253 estimated tokens.
The repeated runner test also showed higher active CPU and peak CPU in this
batch. These measurements do not establish a single benchmark score.

[CLI startup and resource charts](docs/benchmarks.md#offline-startup-and-scripted-tasks)

The local help probe measured 20 runs per condition. It did not open a session
or invoke a model. Separate scripted read, edit and test fixtures passed 27/27
for both Pi and Claude Code. Pi took about 439–443 ms per process and Claude
about 149–150 ms on those fixtures. The transports and tool sets differed.
Claude had the lower process median on these fixtures, while Pi returned fewer
result bytes on all three. [Oh My Pi](https://github.com/can1357/oh-my-pi) passed 15/15 in a separate batch, which
does not establish a timed winner against Pi. In earlier targeted edit-recovery
fixtures, Pi emitted less result text while Oh My Pi resolved an ambiguous
edit that Pi rejected until given a neighboring anchor. See the
[scorecard](benchmark/competitor-scorecard.md) for versions and limits.

For cold `--help` alone, Oh My Pi measured 13.5 ms, Codex CLI 16.8 ms and
Pi 146.4 ms median. These launch probes did not open a session or load a Pi
extension, so they do not establish a coding-task winner. A separate startup
isolation measured Pi with built-in tools at 195.1 ms versus 253.2 ms with
native wrappers, using a fresh compile cache. Those historical wrappers are
not a measurement of the current Superbash profile.

Regenerate the benchmark charts with `python3 scripts/render-harness-comparison.py`.
Apply the same theme to the architecture and archived diagrams with
`python3 scripts/theme-doc-diagrams.py`.

## <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> Architecture

The checked-in configuration removes Pi's built-in read, write, edit and Bash
tools. The [Superbash extension](extensions/superbash/index.ts) handles Pi's
tool interface and delegates execution to the [Rust worker](rust-tools/superbash/).
Optional tools can connect to separate processes such as Chrome and Rex.
See the [extension catalog](extensions/README.md) for the integration layer
and the [test index](tests/README.md) for coverage by component.

<picture>
  <source media="(max-width: 600px)" srcset="docs/assets/architecture/pi-native-mobile.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/pi-native-dark.svg">
  <img src="docs/assets/architecture/pi-native-light.svg" width="700" alt="Pi sends a shell call through the Superbash extension and Rust worker to the local shell. The result returns a preview and status, with a recovery file when saved. Browser, pidx and Rex tools are available on demand.">
</picture>

- **What stays in Pi.** Pi still owns provider selection, sessions, and project context. Superbash changes how local commands run and how much of their output reaches the model; it does not replace Pi’s model loop.
- **What happens when output is clipped.** Superbash keeps the command’s exit status separate from its preview. If a long build hides the failing line and the result includes a recovery path, search or page that saved log instead of rerunning the build. A preview is not a complete log.
- **What loads on demand.** An installed extension or visible slash command does not mean its tool schema is in the model’s context. Use `/extension list` to see available extensions and load one for the task at hand. Optional tools do not turn the local shell into a sandbox.

## <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> Reference

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Reusable scripts

Use `npm run workflow -- help` in the checkout or
`node "$HOME/.pi/agent/scripts/workflow.mjs" help` from another repository.
The interactive `/workflow` command exposes local shortcuts. For example,
`/workflow review summary` gives working-tree counts and
`/workflow check whitespace` checks tracked changes. A bounded patch preview
can omit lines, so review the complete scoped Git diff when needed.

```sh
node scripts/workflow.mjs catalog
npm run release:prep -- summary v1.83.0 HEAD
node scripts/session-cost.mjs --help
```

Choose the actual release base for your repository. Release preparation
summarizes history locally. See [reusable scripts](docs/workflows.md) for
arguments, output limits and verification.

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> Configuration and refresh

Husky's merge and rewrite hooks run `scripts/after-pull.sh` to refresh
dependencies and native builds when needed. After an already-up-to-date pull,
run `sh scripts/after-pull.sh` directly if setup needs repair. Self-heal is
optional. Load it with `/extension on self-heal` and review the confirmation
before it synchronizes shell configuration and native links.

| Setting | Effect |
| --- | --- |
| `PI_CODING_AGENT_DIR` | Pi agent configuration directory |
| `SUPERBASH_BIN` | Override the shell binary for an isolated run |
| `PI_PIDX_BIN`, `PI_PIDX_MAX_INLINE` | Select the index binary or limit inline output |
| `PI_SUBAGENT_MAX_CONCURRENT` | Worker concurrency limit |
| `PI_SUBAGENT_MAX_AUTO_RESUMES` | Limit transient worker resumes |
| `HANDOFF_TURN_LIMIT` | Turn cadence for the handoff offer |
| `PI_MANAGED_INSTALL_ROOT` | Locate managed Pi releases when linking host packages |
| `PI_DASH_PORT` | Dashboard loopback port |
| `PI_DASH_SESSIONS_DIR` | Session directory indexed by the dashboard |
| `PI_DASH_SESSION_BUDGET` | Per-session USD alert threshold, zero disables alerts |
| `PI_TESTS_BADGE_OUT` | Override the output path for the test badge generator |

Pi forwards session identity and model information to shell commands through
`PI_SESSION_ID`, `PI_SESSION_FILE`, `PI_PROVIDER`, `PI_MODEL` and
`PI_REASONING_LEVEL`. The [extension guide](extensions/README.md) covers
additional settings and rule defaults.

### <img src="https://api.iconify.design/withicons-anime/handshake.svg" height="18" alt="" /> How you can help

Run the offline checks on your platform, report setup failures with the
`pidoc` output, or propose a matched benchmark with an independent correctness
check. Documentation and skill fixes are welcome. See
[Contributing](CONTRIBUTING.md), the [code of conduct](CODE_OF_CONDUCT.md)
and [security reporting](SECURITY.md).

### <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> Docs

- [Native tools](docs/native-tools.md) and [Superbash execution](docs/native/superbash.md)
- [Skills](docs/skills.md), [agent roles and prompts](docs/features.md)
- [Subagent orchestration](docs/subagent-orchestration.md)
- [Design rules](rules/design-rules.md) and [harness engineering skill](skills/harness-engineer/SKILL.md)
- [Development](docs/development.md), [extension catalog](extensions/README.md) and [changelog](CHANGELOG.md)
- [Benchmark methods and results](docs/benchmarks.md)

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Verification

For an install check, see [Quick start](#quick-start). To reproduce the
shell output check without inference, see the [first task](#first-task).
[Offline verification](benchmark/README.md) lists the remaining fixtures.

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Development

```sh
npm run typecheck
npm run lint:agents
npm run doc:check
npm test
npm run dashboard:build
```

`npm run check` runs these checks together. `npm run doc:check` runs Docheck,
the context budget check and the prompt audit. For Rust changes, use
`cargo test --manifest-path rust-tools/Cargo.toml --locked`. The
[development guide](docs/development.md) covers the workspace, Pi upgrade
preflight and platform requirements. See [Contributing](CONTRIBUTING.md)
and the [MIT license](LICENSE).

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> License

[MIT](LICENSE) © nurmdrafi
