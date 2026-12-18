# pi-native

A measured performance harness for the official Pi coding agent: native Rust tools, fail-closed permission gates, and token-efficient context management layered on top of unmodified Pi.

![pi-native logo](docs/assets/pi-native-logo.jpg)

[![stars](https://img.shields.io/github/stars/nurmdrafi/pi-native?label=stars&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/nurmdrafi/pi-native/ci.yml?label=CI&logo=githubactions&logoColor=2088FF&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/actions/workflows/ci.yml)
[![tests](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fnurmdrafi%2Fpi-native%2Fmain%2F.github%2Fbadges%2Ftests.json&style=flat-square)](tests/)
[![release](https://img.shields.io/github/v/release/nurmdrafi/pi-native?logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/releases)
[![last commit](https://img.shields.io/github/last-commit/nurmdrafi/pi-native?label=last%20commit&logo=github&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/commits)
[![license](https://img.shields.io/badge/license-MIT-2ea44f?logo=opensourceinitiative&logoColor=white&labelColor=24292f&style=flat-square)](LICENSE)
[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/nurmdrafi/badge.svg)](https://hub.xerj.org/contributors/nurmdrafi)
[![pi coding agent](https://img.shields.io/badge/pi-coding_agent-8A2BE2?logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/earendil-works/pi-coding-agent)
[![macOS](https://img.shields.io/badge/macOS-6e7681?logo=apple&logoColor=A2AAAD&labelColor=24292f&style=flat-square)](rules/portability.md)[![Linux](https://img.shields.io/badge/Linux-FCC624?logo=linux&logoColor=FCC624&labelColor=24292f&style=flat-square)](rules/portability.md)
[![rust](https://img.shields.io/badge/rust-default-DEA584?logo=rust&logoColor=white&labelColor=24292f&style=flat-square)](#quick-start)
[![Rex](https://img.shields.io/badge/Rex-optional-6e7681?labelColor=24292f&style=flat-square)](docs/subagents.md)
[![skills](https://img.shields.io/badge/skills-manual-2563eb?logo=readthedocs&logoColor=8CA1AF&labelColor=24292f&style=flat-square)](docs/skills.md)
[![extensions](https://img.shields.io/badge/extensions-ts-2563eb?labelColor=24292f&style=flat-square)](extensions/README.md)
[![issues](https://img.shields.io/github/issues/nurmdrafi/pi-native?label=issues&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/issues)
[![contributors](https://img.shields.io/github/contributors/nurmdrafi/pi-native?style=flat-square)](https://github.com/nurmdrafi/pi-native/graphs/contributors)
![Harness engineering: Codex](docs/assets/codex-harness-badge.svg)
<br>
[![node](https://img.shields.io/badge/node-%E2%A5%BC%2022.19%20%C2%B7%20.nvmrc%2024-339933?logo=nodedotjs&logoColor=5FA04E&labelColor=24292f&style=flat-square)](#quick-start)

pi-native is **not** a rewrite of Pi Coding Agent. It is a performance layer on top of the official agent, [earendil-works/pi-coding-agent](https://github.com/earendil-works/pi-coding-agent). The agent you run stays official; pi-native never forks it.

Nothing is migrated or replaced. Existing sessions, skills, extensions, and auth keep working where they are: pi-native drops in as the `~/.pi/agent` config directory and swaps the tool layer underneath.

**Same Pi, much faster tools + much less context bloat.** Both halves are measured; every number below comes from the benchmark harness in this repo.

## <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Why this exists

Coding-agent configs decay: always-on prompt bloat, machine-specific paths, undocumented setup rituals. This harness treats the config as an engineered product: one `~/.pi/agent/` directory configures a coding-agent workstation on any macOS or Linux machine — lean behavioral core, skills loaded only on invocation, always-on extensions enforcing tool-call rules, a bounded startup prompt measured with an offline fixture. The measured bytes are not provider token counts.

## <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> What it does

- Native Rust tools (`piread`, `piedit`, `superbash`, `piwrite`, `pidx`) replace `read`, `edit`, `bash`, `write`, and session-log parsing — same parameters, so a tuned pi setup runs unchanged; `pidx` is opt-in per session (`/pidx on`) so its schema costs no prompt tokens until needed ([docs/native-tools.md](docs/native-tools.md))
- Every tool call crosses a permission gate before it runs ([docs/native-tools.md](docs/native-tools.md#rust-tools-architecture))
- Context stays small by default: windowed reads, bounded diffs, hard output caps ([docs/native-tools.md](docs/native-tools.md))
- Dashboard tracks cost and health live: overview, sessions, subagents, permission-gate, and live tabs over SSE, with token spend, cache hit rate, tool/subagent/gate metrics, and per-session USD budget alerts ([dashboard/](dashboard/))
- Subagents run sandboxed with the gate re-enabled inside; each child declares its write scope, so parallel work never clobbers files ([docs/subagents.md](docs/subagents.md))
- `/handoff <goal>` drafts a compaction-aware context-transfer prompt and seeds a new session with it; auto-offers once per session at the turn cadence limit ([extensions/README.md](extensions/README.md))
- Self-heal repairs the PATH pin, native binaries, and the PCRE2 `rg` on session start after a pull or pi update ([extensions/README.md](extensions/README.md))
- Zero init: clone into `~/.pi/agent`; every later pull re-checks the setup itself ([docs/zero-init.md](docs/zero-init.md))
- No silent fallback: native tools always execute the Rust binary; terminal failure throws an error plus one stderr line; built-ins only by explicit configuration ([docs/native-tools.md](docs/native-tools.md))

## <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Benchmarks

Historical matched-workload benchmarks report p50 for the built-in Pi tools and native Rust tools. See the [December 16 offline comparison](benchmark/runs/harness-offline-2026-12-16.md) for the newer startup and tool measurements. Bars are exactly proportional within each row (each row scaled to its own max); rows trading speed for smaller context say so in the chart notes. The plotted 4 KB piwrite latency is from the serve fixture, not the active one-shot dispatcher:

![Chart, two panels: dispatch latency p50 in ms, five workloads, Pi Native 1.4x to 3.5x faster than Pi Coding Agent; and throughput in MB/s, wins from 1.88x to 18x with the pibash pipe 0.70x and pidx cold-index 0.68x losses kept visible in grey](docs/assets/benchmarks/bench-speed.svg)

![Chart, three panels: peak RSS in KiB, 48x to 171x lower on three identical workloads; model-visible context bytes, 273,312 before vs 15,569 after, minus 94.3 percent; and pidx session-log re-scan, cold 2.1 s vs warm 28 ms, about a 75x cold-to-warm ratio](docs/assets/benchmarks/bench-footprint.svg)

The all-tools chart regenerates with `node scripts/bench-charts.mjs` — output
defaults to `docs/assets/benchmarks/all-tools.svg`; set `PI_BENCH_CHART_OUT`
to write it elsewhere.

## <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> Quick start

Start with Git on macOS or Linux. On a brand-new Mac, running `git --version` may prompt you to install Apple’s Command Line Tools before you can clone.

```sh
git clone https://github.com/nurmdrafi/pi-native.git ~/.pi/agent
cd ~/.pi/agent
sh scripts/setup.sh --install
export PATH="$HOME/.pi/agent/bin:$PATH"
```

`--install` provisions missing system prerequisites, resolves the host Pi packages, and builds the harness. It uses Homebrew on macOS when needed, apt or dnf on Linux, and the Pi installer for a missing Pi or Node. If macOS opens the Command Line Tools installer, finish it and rerun setup. Installers may prompt for confirmation or sudo; on other Linux distributions, provision missing system packages manually. Without `--install`, setup only installs checkout dependencies and builds. `--check` reports blockers, optional tools, and search tools the build will install, without making changes. Install [Rex](docs/subagents.md) separately on hosts it supports, only if you use subagents.

After a pull that merges or rebases, Husky runs `scripts/after-pull.sh` to repair project dependencies and refresh builds. If Git reports "Already up to date", run that script directly or rerun setup. See [Rust tool development](docs/development.md#rust-tool-development) and [web research setup](docs/development.md#web-research-setup).

Verify and start pi:

```
$ ~/.pi/agent/bin/pidoc
# expect 0 FAIL (warnings are OK)

$ pi
# First run regenerates npm/, git/, models-store.json automatically; setup populated bin/.
```

To persist the `PATH` change so new terminals resolve the same tools, add it to your shell configuration (zsh: `~/.zshenv`; bash: `~/.bashrc`):

```sh
export PATH="$HOME/.pi/agent/bin:$PATH"
```

Setup builds the gitignored native binaries and `pidoc` in `bin/`, and installs a local `rg` (with PCRE2) or `fd` if no suitable executable is on `PATH`. Check the `rg-pcre2`, `piread`, and `shell-path` rows in `pidoc`. If Pi supplied Node and you want to run `npm` or Node-based Git hooks from your shell, add `${XDG_DATA_HOME:-$HOME/.local/share}/pi-node/current/bin` to `PATH` too. Setup also creates the Unix launcher for [local media previews](docs/development.md#local-media-previews), which has a standalone Windows entry point.

### Terminal controls

Use `/commands` to search command examples and draft one without running it.
`/browser pages` is a tab picker. Browser reports, `/worktree` results, and
`/permissions` status are read-only: scroll with arrow keys, Page Up/Down or
the mouse wheel, press **C** to copy, and press **Esc** to close. Prompts and
drafts you explicitly choose to edit are still editable.

### Desktop pet controls

On macOS, interactive Pi processes share one draggable Codex pet that reflects activity across connected sessions. It stays where you drag it, even when Rex moves, and clicking it does not take typing focus. Pi downloads the artwork from OpenAI in the background. The desktop pet requires existing Swift command-line tools, but no Accessibility or Screen Recording permission. On other platforms, use `/pets widget`.

| Control | Action |
| --- | --- |
| Drag with the left mouse button | Move the detached pet |
| Left-click or `/pets pet` | Pet it |
| Right-click or `/pets feed` | Feed it |
| `/pets toggle` | Show or hide the pet without waiting for startup |
| `/pets show` | Show the detached desktop pet |
| `/pets` | Preview and choose from eight sprites without changing modes |
| `/pets NAME` | Select a companion directly without opening the picker |
| `/pets overlay` | Pin it to the frontmost Rex window's top-right corner |
| `/pets detach` | Switch from pinned to draggable |
| `/pets widget` | Use the in-terminal widget |
| `/pets hide` or `/pets off` | Close the shared desktop pet; use `/pets show` to bring it back |

The pet starts automatically only when you launch Pi, not when you use `/new`, `/resume`, or `/reload`. It reflects Pi activity without adding anything to the model prompt. See [the pet extension notes](extensions/pet/README.md) for window tracking details.

## <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> Architecture

<p align="center">
  <img src="docs/assets/diagrams/pi-native-architecture-dark.png" alt="pi-native architecture" width="960" />
</p>

▶ Interactive view: [pi-native architecture](https://htmlpreview.github.io/?https://github.com/nurmdrafi/pi-native/blob/main/docs/assets/diagrams/pi-native-architecture.html)

Every tool call: the extension intercepts the built-in call, the permission gate authorizes it fail-closed, the Rust binary executes it — persistent daemon (`--serve`, NDJSON over stdio) on the hot path, one-shot spawn as fallback. Terminal failure throws a tool error plus one stderr line, never a silent built-in run. Tests pin daemon and one-shot paths byte-identical; `details.via` records the serving path. Deep dive: [docs/native-tools.md](docs/native-tools.md#rust-tools-architecture).

Repository map: [extensions/](extensions/) integrates with Pi; [rust-tools/](rust-tools/) implements the native binaries. See the [test index](tests/README.md) for checks, including those for the separate [dashboard](dashboard/) app. The [benchmark guide](benchmark/README.md) covers runners and recorded results. [rules/](rules/) holds written agent guidance loaded on demand; [skills/](skills/) and [docs/](docs/) hold task-specific workflows and references.

## <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Skills & subagents

Skills are manual (`/skill:<name>`) and validator-enforced; bodies enter context only when invoked ([docs/skills.md](docs/skills.md)).

Each spawn declares its write scope: overlapping spawns queue FIFO behind the owner; disjoint work runs fully parallel — no hand-planning around file collisions. Subagents run on Rex, gated off by default, sandboxed with the permission gate re-enabled inside. Per-child budgets (wall-clock, turns, USD) stop at the limit; only summaries return to the parent; the dashboard tracks each child's health and cost live. Deep dives: [docs/subagents.md](docs/subagents.md) · [docs/subagent-orchestration.md](docs/subagent-orchestration.md) · [extensions/subagents/README.md](extensions/subagents/README.md)

## <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> Environment keys

Native-tool spawns re-set the session keys from the live tool context (`extensions/superbash/index.ts`); subagent workers get identity keys on spawn (`extensions/subagents/index.ts`). User-set knobs pass through the same environments:

| Key                   | Set by     | Carries                                                        |
| --------------------- | ---------- | -------------------------------------------------------------- |
| `PI_SESSION_ID`       | superbash     | current session id                                             |
| `PI_SESSION_FILE`     | superbash     | session file path                                              |
| `PI_PROVIDER`         | superbash     | active model provider                                          |
| `PI_MODEL`            | superbash     | active model id                                                |
| `PI_REASONING_LEVEL`  | superbash     | thinking level, when one is active                             |
| `PI_CODING_AGENT_DIR` | override   | agent config dir (default `~/.pi/agent`); forwarded to workers |
| `PI_MANAGED_INSTALL_ROOT` | Pi launcher | managed releases directory; used by `link-pi` to locate the host packages |
| `PI_SUBAGENT_NAME`    | subagents  | worker display name                                            |
| `PI_SUBAGENT_MAX_CONCURRENT` | user | cap on simultaneous subagent spawns (default 5; <1 unlimited) |
| `PI_SUBAGENT_MAX_AUTO_RESUMES` | user | auto-resume attempts after a transient provider error before the child fails (default 2; 0 disables) |
| `PI_PIDX_MAX_INLINE`  | user       | pidx inline-output cap before spill (default 2000)             |
| `PI_READ_BROAD_TRIAL` | user       | set to `1` to trial a 40-line / 2,048-byte broad-read profile (default off) |
| `PI_FINAL_TOOL_BUDGET` | user     | set to `1` to trial one whole-result text budget per tool result, gate notices included (Phase 2; default off) |
| `PI_DASH_PORT`        | user       | dashboard server port (`npm run dashboard`; default 8787)      |
| `PI_DASH_SESSIONS_DIR`| user       | dashboard sessions tree to index (default `~/.pi/agent/sessions`) |
| `PI_DASH_SESSION_BUDGET` | user  | dashboard per-session cost budget in USD for alerts (0 disables) |
| `HANDOFF_TURN_LIMIT`      | user | turns before the auto handoff offer (default 120) |

Workers also inherit the internal parent-to-child plumbing (`PI_SUBAGENT_AGENT`, `PI_SUBAGENT_SESSION`, `PI_SUBAGENT_ID`, `PI_SUBAGENT_ALLOWED`, `PI_SUBAGENT_ACTIVITY_FILE`, `PI_SUBAGENT_SURFACE`, `PI_SUBAGENT_AUTO_EXIT`), classified in the env-var allowlist in [rust-tools/docheck/src/main.rs](rust-tools/docheck/src/main.rs).

## <img src="https://api.iconify.design/withicons-anime/handshake.svg" height="18" alt="" /> How you can help

- **small**: run a benchmark arm from [benchmark/runs/](benchmark/runs/) on your hardware and file the numbers — host-noise bounds sharpen with every report.
- **small**: docs fixes — broken anchors, stale numbers, clearer quick-start steps.
- **medium**: new skills under [skills/](skills/): one skill, one job, validator-clean (`npm run check`).
- **medium**: portability reports — shells and package managers beyond the tested set (zsh, bash; brew, apt).
- **larger**: attack a losing or parity row in the [benchmarks](#benchmarks); the harness, corpus generator, and raw results are in-tree.

Issues and PRs: [issue tracker](https://github.com/nurmdrafi/pi-native/issues).

## <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> Docs

- [Native tools](docs/native-tools.md): tools, env keys, performance, context shaping
- [Architecture](docs/native-tools.md#rust-tools-architecture): dispatch ladder, daemon protocol, per-tool pipelines
- [Skills](docs/skills.md): roster and validator-enforced layout
- [Subagents](docs/subagent-orchestration.md): gating, sandboxing, agent table
- [Zero-init](docs/zero-init.md): the two-rung bootstrap ladder and what the hot path costs
- [Design rules](rules/design-rules.md): context layers, token budget, portability
- [Harness engineering](skills/harness-engineer/SKILL.md): `/skill:harness-engineer` loads checkout-only rules and context-budget checks on request
- [Development](docs/development.md): repo layout, scripts, sync, providers
- [Benchmarks](benchmark/README.md): harness arms, raw runs, filing numbers on your hardware
- [extensions/README.md](extensions/README.md): extension and permission-gate rule catalog
- [CHANGELOG.md](CHANGELOG.md): every change with what / why / risk / measured delta

## <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Development

Requirements: Node ≥ 22.19 with npm (`.nvmrc` pins 24), Cargo and rustc ≥ 1.88, platform C build tools, Git, curl, and a resolvable Pi host. Use `sh scripts/setup.sh --check` to check prerequisites or `--install` to provision missing ones.

```sh
sh scripts/setup.sh     # project deps, Pi links, native builds, health check
npm run check           # typecheck → agents lint → doc check → tests (full pre-commit gate)
npm run gate:eval       # permission-gate fixture metrics (one final JSON line)
npm run daemons:kill    # kill stale native daemons after a rebuild
```

On macOS, check an already-staged Pi SDK with `npm run pi:upgrade-check -- /path/to/pi-coding-agent`. It uses a temporary harness and does not relink your live install. The check sets `PI_OFFLINE=1` to disable Pi's startup networking and `PI_SKIP_VERSION_CHECK=1` to skip the release check. These Pi flags are not a network sandbox.

Sync is plain git: push from the source machine, `git pull` on the target (husky re-runs `scripts/after-pull.sh`); `sh scripts/setup.sh --install` covers a fresh clone. Script table, providers, and machine-local paths: [docs/development.md](docs/development.md).

## <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> License

[MIT](LICENSE) © nurmdrafi
