# pi-native

<img src="docs/assets/pi-native-mark.svg" alt="pi-native terminal mark" width="64" height="64">

**Official Pi with capped shell output, tools on demand, and a local session dashboard.**

In matched live trials, **pi-native passed 24/24 at 12.5% lower estimated cost per success than Microsoft FreeHand.**

[Quick start](#quick-start) · [Features](#features) · [Benchmarks](docs/benchmarks.md) · [Development](docs/development.md)

## Benchmarks

![Estimated USD per pass: pi-native $0.000534, Microsoft FreeHand $0.000610, Codex CLI $0.001489.](docs/assets/benchmarks/matched-cost.svg)

| Harness | Passed | Median | Estimated cost / pass |
| --- | ---: | ---: | ---: |
| **pi-native** | **24/24** | **12.72 s** | **$0.000534** |
| Microsoft FreeHand | 24/24 | 13.14 s | $0.000610 |
| Codex CLI | 24/24 | 16.03 s | $0.001489¹ |

Matched GPT-6-Luna Low trials, December 18, 2026, on an earlier pi-native configuration. Pi-native used **30.5% fewer uncached input tokens** but **6.8% more total input tokens** than Microsoft FreeHand. The median speed difference wasn’t conclusive. Costs are estimates, not bills. ¹Codex uses the upper estimate because cache writes were not reported separately.

[See the full competitor matrix, runtime and resource graphs, and comparison limits](docs/benchmarks.md).

## Quick start

On a fresh macOS or Linux setup, check out the R&D branch documented here:

```sh
git clone --branch freehand https://github.com/nurmdrafi/pi-native.git ~/.pi/agent
cd ~/.pi/agent
sh scripts/setup.sh --check
sh scripts/setup.sh --install
export PATH="$HOME/.pi/agent/bin:$PATH"
pidoc
pi
```

`--check` reports prerequisites. `--install` may prompt before installing dependencies. Already use Pi? See [setup](docs/development.md) and [machine-local state](docs/machine-local.md) before changing your existing configuration. Pi-native uses the official Pi CLI, not a fork.

## Features

| When | What you get | Try it |
| --- | --- | --- |
| **At startup** | Superbash, the model-facing shell. It keeps command output compact and provides a recovery reference when it saves the full log. | Ask Pi to run a test and identify the first useful failure. |
| **On demand** | Session lookup, goals and handoff, browser, 35 skills, and 10 prompt templates. | `/pidx on`, `/goal`, `/handoff`, `/browser on`, or `/skill:<name>`. |
| **Opt-in** | Rex workers with write scopes and budgets, a permission gate, local image viewing, and a terminal or desktop pet. | [Setup and activation](docs/features.md) · `/pets` |
| **Separate local tools** | Cost and cache dashboard, setup diagnostics, documentation checks, reusable scripts, and usage audits. | `npm run dashboard`, `pidoc`, `npm run doc:check`. |

[See every feature, command, skill, prompt, and agent role](docs/features.md). Pi still discovers project instructions normally. The permission gate is not an OS sandbox.

## How output recovery works

```mermaid
flowchart LR
  A[Pi calls Superbash] --> B[Shell runs once]
  B --> C[Compact preview and exit status]
  B -. Large output .-> D[Saved local output]
  D -. Read only the missing part .-> C
```

Read the saved output when the preview omits something useful. A lost reply is not permission to rerun a command that may already have executed.

[Native tools](docs/native-tools.md) · [Offline verification](benchmark/README.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
