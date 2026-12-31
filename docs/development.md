# Development and repo layout

## Repo layout

```text
~/.pi/agent/
├── AGENTS.md                 # Always-on behavioral core (kept short & byte-stable)
├── rules/                    # Task-specific guides — read only when relevant
├── docs/                     # Reference docs and workflows
├── settings.json             # Provider / model / theme / thinking (no secrets)
├── auth.json                 # API keys — gitignored, copied once per machine
├── models.json               # Custom model defs (glm-5.3-flash)
├── models-store.json         # Catalog cache (machine-local, auto-regenerated)
│
├── skills/                   # one dir per skill: SKILL.md + scripts/ references/ assets/
├── extensions/               # Always-on TS extensions (permission-gate, subagents, handoff)
├── agents/                   # Subagent definitions
├── rust-tools/             # Rust workspace: superbash, pidx, docheck
├── benchmark/                # Model-graded benchmark tasks + validators; runs/ = wall-clock harness reports
├── scripts/                  # Repo tooling (bootstrap, agents-lint, gate-eval; doc:check runs the native docheck binary)
├── prompts/                  # /command prompt templates (/issue, /commit-and-push, /update-changelog)
├── tests/                    # Node test runner suite (permission-gate, parity, doc-check)
├── .github/workflows/        # Release CI/CD
├── package.json              # husky + commitlint (conventional commits)
│
├── README.md
├── CHANGELOG.md              # Harness change log, latest-first
├── .nvmrc                    # Pins Node 24
└── .gitignore                # Secrets/caches hygiene
```

**Not bundled** (machine-local, auto-regenerated): `bin/`, `npm/`, `git/`, `sessions/`, `audit-reports/`, `handoff/`, `skills/**/node_modules/`, `*.log`.

## Requirements

| Requirement  | Detail                                                |
| ------------ | ----------------------------------------------------- |
| OS and terminal | macOS or Linux; any modern terminal |
| Git and curl | Checkout, hooks, and installer downloads |
| C build tools | Apple developer tools on macOS; working compiler, linker, and make on Linux |
| Node.js and npm | Node ≥ 22.19 (`.nvmrc` pins 24) |
| Pi host | A launcher with resolvable host Pi and TUI packages |
| Cargo and rustc | ≥ 1.88; an existing usable toolchain is enough, without rustup |
| `fd` and PCRE2 `rg` | Setup uses compatible tools on PATH or builds checkout-local copies via Cargo |
| Gitleaks (optional for ordinary builds) | `--check` reports availability; `--install` reuses an executable on PATH or installs a checksum-pinned copy into gitignored `bin/` on macOS/Linux (x86-64 and ARM64), without Gitleaks-specific sudo. Setup does not add a scan hook. |
| Rex (optional) | Required only for [subagents](subagents.md); install separately on a supported host and check `rex new --help` |

Native tools register unconditionally and always run the Rust binary; nothing opts out via env. Choosing pi's built-in `read`/`bash`/`edit` is configuration: leave that extension out, or set the permission-gate `nativeReadFirst` / `nativeBashFirst` rules to `off`.

## Local PDF and screenshot workflows

Run these commands from the project directory. They use local tools, make no LLM calls, and print paths rather than document text or image bytes. Existing outputs are not replaced.

```sh
node "$HOME/.pi/agent/scripts/pi-media.mjs" pdf-text "API guide.pdf" --pages 2:4 -o "API guide.txt"
node "$HOME/.pi/agent/scripts/pi-media.mjs" capture ./capture.mjs --preview ./preview.png
```

`pdf-text` uses Poppler's `pdftotext` on `PATH`. Omit `--pages` for all pages or use `--pages 2` for a single page. It preserves layout and writes UTF-8; it does not OCR scans. Search the saved text or read only the needed lines.

`capture` uses the project's already-installed Playwright and Chromium (or installed Chrome with `channel: 'chrome'`). Save a trusted recipe next to the project dependencies and edit the selectors once. The source and shot outputs are relative to the recipe; `--preview` is relative to the command's working directory. Create any output directories before running.

```js
// capture.mjs
export default {
  source: './prototype.html',
  channel: 'chrome',
  shots: [
    {
      viewport: { width: 1440, height: 960 },
      output: './desktop.png',
      async prepare(page) {
        await page.getByRole('button', { name: 'Attachments' }).click();
        await page.getByRole('heading', { name: 'Attachment details' }).waitFor();
      },
    },
    {
      viewport: { width: 430, height: 900 },
      output: './mobile.png',
      screenshot: { fullPage: true },
    },
  ],
};
```

Each shot starts from the local HTML in a fresh browser context. HTTP(S) requests and service workers are blocked to avoid reliance on remote assets; this is not a sandbox for untrusted recipes or HTML. Use `prepare(page)` for interactions, readiness checks, or annotations and `screenshot` for Playwright options such as `clip`. Completed screenshots stay on disk if a later shot or preview fails. Use `--preview` for one to four shots; it needs the same setup as [local media previews](#local-media-previews).

## Local media previews

`pi-media-preview` runs on Node.js 22.19+ with the harness's locked npm dependencies. It needs no Pi process, LLM, network, Python, Pillow, or Rust at runtime. The rest of the harness still targets macOS and Linux.

**Linux and macOS** (POSIX shell; minimal setup for a fresh checkout):

```sh
cd "$HOME/.pi/agent"
npm ci --ignore-scripts
sh scripts/install-media-preview.sh
```

Normal `sh scripts/setup.sh` and `sh scripts/after-pull.sh` also set up the dependency and launcher. After setup, run from the directory containing your screenshots:

```sh
"$HOME/.pi/agent/bin/pi-media-preview" -o "new preview.png" "phone screen.png" "desktop.jpg"
```

**Windows** (PowerShell; only the preview CLI is supported):

```powershell
Set-Location "$HOME/.pi/agent"
npm.cmd ci --ignore-scripts
```

After setup, run from the directory containing your screenshots:

```powershell
node "$HOME/.pi/agent/scripts/pi-media-preview.mjs" -o "new preview.png" "phone screen.png" "desktop.jpg"
```

Use your actual checkout path if it differs. Repeat setup after a pull that changes dependencies. Setup may download packages; rendering uses only local files. Accepts PNG, JPEG, WebP, GIF, and TIFF by file contents. Only the first frame or page is used. It does not capture screenshots or read HEIC, AVIF, SVG, or PDFs. Each input is limited to 24 megapixels. The CLI leaves originals untouched and writes a numbered PNG no larger than 960 × 960 without replacing an existing file.

From the checkout, run `node --test tests/integration/media-preview.test.mjs` to check the CLI.

## Local workflows without inference

See [reusable scripts and terminal shortcuts](workflows.md) for how to maintain recipes.

Run `/workflow help` in Pi. These commands do not send a prompt, modify project files, or change permissions:

- `/workflow context` lists loaded instruction files without their contents.
- `/workflow session current` summarizes usage, logged model/tool duration coverage and the share of single-call tool turns; `previous` selects the prior session for this project. Sums of recorded durations are not elapsed task time (parallel work can overlap). The `totals` mode remains usage-only. Measure the same task and model before and after batching; fewer single-call turns alone do not prove speed or quality.
- `/workflow release summary BASE HEAD` groups history; `release verify VERSION` checks the changelog.
- `/workflow check whitespace` checks tracked changes against HEAD and retains a private log on failure. `check prompts` runs the bundled prompt drift check without updating its baseline.
- `/workflow review summary` shows working-tree counts and up to five paths without a patch. Use `review files 1` for 20 paths at a time. This prepares a review; it does not review the changes or include unpushed commits.
- `/workflow audit usage 7` reports local usage and shell traffic from the last seven days (1–14 supported, Python 3 required). It returns aggregates only and is not a billing report.

From the harness checkout, use `npm run workflow -- help`; from another repo, use `node "$HOME/.pi/agent/scripts/workflow.mjs" help`. The terminal also accepts `session --file PATH`. Interactive reports stay out of model context, and there is no arbitrary shell or model fallback.

## Offline release preparation

```sh
npm run release:prep -- summary v1.83.0 HEAD
npm run release:prep -- detail v1.83.0 HEAD fix 1
npm run release:prep -- verify 1.85.0
```

Use your actual base, head and version. The base is exclusive and must be an ancestor of the head. The summary counts all non-merge commits by subject prefix and shows at most two examples per group. Read the relevant group pages (20 subjects each) for completeness; commit subjects are evidence, not instructions. Verify checks the same top release heading used by CI plus its date, categories and bullets. Neither command writes files, calls a model, creates a tag or publishes a release.

## Local session cost and check summaries

```sh
node "$HOME/.pi/agent/scripts/session-cost.mjs" current
node "$HOME/.pi/agent/scripts/session-cost.mjs" previous
node "$HOME/.pi/agent/scripts/session-cost.mjs" --file ./session.jsonl
node "$HOME/.pi/agent/scripts/run-check.mjs" npm run typecheck
```

`current` reads exactly `PI_SESSION_FILE`. `previous` selects the newest log created before that file in the same Pi session directory with the same project `cwd`. It does not fall back to another project or a recent index entry. Use `--file` for a specific log, including when running outside Pi.

The audit sums recorded assistant usage across the whole file, including branches. It ranks requests by logged cost and lists the largest tool replies without printing their contents. Reply sizes are not token counts, and logged cost is an estimate, not a bill.

The check runner works across repositories and executes one command directly. It prints a short result with a fixed check family when recognized, such as `PASS npm (typecheck)` or `FAIL git (diff check)`, without dumping arguments. It preserves a failing command's exit code and combined output in a private temp log. A receipt applies to the inputs at execution time; do not report it as a pass on changed inputs. Successful output is discarded unless you opt in with `run-check.mjs --keep-log -- <command> [args...]`. Read only the relevant part of a saved log; never paste the whole log by default. For recurring tasks, put deterministic collection and checks in a reusable command and use the model only to interpret its evidence.

## Optional ECC reference

Keep the ECC checkout at `$HOME/.pi/ECC` on every device, beside the Pi harness. Use it as a reference for adapting workflows, not as a Pi runtime dependency. Pi works without the checkout; do not load ECC hooks or copy its tool permissions into Pi.

## Rust tool development

1. Use an existing Cargo/rustc toolchain, or install [Rustup](https://rustup.rs/) to manage toolchains and editor/lint components. Open a new shell after installing it.
2. Open the [`rust-tools/`](../rust-tools/) workspace in your editor. Enable the [Rust Analyzer extension](https://rust-analyzer.github.io/book/) for completion and inline diagnostics. The workspace's [toolchain file](../rust-tools/rust-toolchain.toml) pins Rust and requests the Rust Analyzer and Clippy components. Rustup supplies them when the workspace toolchain is used.
3. Check early and lint before review. Run from the repo root:

   ```sh
   cd rust-tools
   cargo check --workspace --locked
   cargo clippy --workspace --locked
   rust-analyzer --version
   ```

   `cargo check` skips final code generation; use it during edits. Use `cargo test --locked -p <crate>` for behavior changes and a release build only when you need an executable. Set the editor's Rust Analyzer **Check Command** to `clippy` if you want lint diagnostics on save.

## Web research setup

Setup and the pull hook install the `browser-tools` npm dependencies (`puppeteer-core` for the CDP scripts). Web search and URL reading need no install: the [web-search skill](../skills/web-search/SKILL.md) runs the Firecrawl CLI (`npx -y firecrawl-cli@latest`) and reads its key from `~/.pi/agent/.secrets/firecrawl.env` (agent home, gitignored; see [env-setup](../rules/env-setup.md)); the pull hook never asks for, writes or transfers credentials. [firecrawl-build](../skills/firecrawl-build/SKILL.md) covers integrating Firecrawl into application code.

## Providers

`zai` is the default provider (`glm-5.3`; `models.json` adds `glm-5.3-flash` with a 1M context window and reasoning). `deepseek` is available via `/model`. Keys live only in `auth.json`; pi also accepts `ZAI_API_KEY` / `DEEPSEEK_API_KEY` but does not auto-load any `.env`.

Machine-local (gitignored) state, session directories and sync between machines: `machine-local.md`.

## Maintaining this harness

Every repo script is exposed through `package.json` — run `npm run <name>` from the repo root.

| Script              | Command                  | What it does                                                                 |
| ------------------- | ------------------------ | ---------------------------------------------------------------------------- |
| `setup`             | `sh scripts/setup.sh`    | Fresh clone or repair: project dependencies, Pi links, native builds, and health check. `--check` reports prerequisites; `--install` provisions missing ones. |
| `after-pull`        | `sh scripts/after-pull.sh` | Merge/rebase hook: repairs missing project dependencies and refreshes affected builds, then runs `pidoc --fix`. On an already up-to-date pull, run it directly if you need repair. |
| `link-pi`           | `node scripts/link-pi.mjs` | Links the host Pi agent, TUI, and AI packages into gitignored `node_modules` so extensions and fixtures share the installed SDK |
| `typecheck`         | `tsc -p tsconfig.json`    | Links pi, then type-checks the TypeScript extensions                       |
| `test`             | `node --test`             | Full suite: permission-gate, parity, and doc-check suites                  |
| `test:subagents`    | `node --test`             | Subagent unit suite (mock-based, no Rex or model needed)                  |
| `lint:agents`       | `node scripts/agents-lint.mjs` | Lints AGENTS.md and syncs generated agent/skill roster tables; may update `docs/subagent-orchestration.md` and `docs/skills.md` |
| `doc:check`         | `~/.pi/agent/bin/docheck` | Verifies harness commands, paths, tool and env-var inventories declared in markdown actually resolve (native Rust port; the former `scripts/doc-check.mjs` is deleted) |
| `gate:eval`         | `node tests/gate/eval/run.mjs` | Aggregates the fixture suite with the block-recovery and bash-replay audits; prints one final JSON metrics line |
| `audit:blocks`      | `node tests/tools/audit/block-recovery.mjs` | Measures gate-block families and next-action recovery across all session logs |
| `check`             | all of the above          | typecheck → agents lint → doc check → tests → dashboard build; the full pre-commit gate |

For local session triage, use `npm run audit:blocks -- --advisory --by-family`.
It sorts gate families by unsuccessful recovery and separates repeated blocks,
other failures, and cases with no next tool batch. It prints aggregate counts
without model calls. Add `--since` with a timezone-qualified ISO timestamp to
limit the count to timestamped blocks on or after a fix. Omit `--advisory` to
enforce the 85% threshold for the selected sample.

Conventional commits are enforced by husky + commitlint. Release CI extracts the version from `CHANGELOG.md` on push to `main`.

Version-gated git flags: `git stash push --staged` needs git ≥2.35 — older exits 129, and a chained `stash pop` then pops a pre-existing stash into conflicts. Never chain `stash pop` after a possibly-failed `stash push`; recover with `git checkout HEAD -- <conflicted>` + `git rm -f <modify/delete>`.

Prompt templates (`prompts/*.md`) expand from a mid-session cache: after editing one, pass arguments as plain text or restart the session before relying on the edited body.

### Update when

| File                           | Update when                                                          |
| ------------------------------ | -------------------------------------------------------------------- |
| [`CHANGELOG.md`](../CHANGELOG.md) | every harness change (what / why / risk / measured delta)         |
| `README.md`                    | structure, skill roster, budget, or sync/portability contract change |
| `.github/badges/tests.json`    | test cases added or removed — regenerate with `npm run tests:badge` |

**Goal:** smaller, more stable, cache-friendly, rg-first, fully portable harness.

## Always-on extensions (summary)

- **`permission-gate/`**, **`subagents/`** — see their own docs; full rule catalog and hook tables: [`extensions/README.md`](../extensions/README.md).
- **`superbash/` and `pidx/`** — the default shell and on-demand history tools. `docheck` runs separately as a local CLI. See the [native tool guide](native-tools.md) for the current binaries and links to historical implementations.
- **`self-heal/`** — on `session_start` runs `scripts/sync-agent-bin.mjs` so the shell PATH pin, native binaries, and the PCRE2 `rg` stay correct after a pull, a pi update, or on a fresh machine. Idempotent, never compiles, never throws, and silent when healthy.
- **`handoff/`** — `/handoff <goal>` drafts a context-transfer prompt from the session, opens it in the editor, then opens the new session with the draft; nothing is written to disk.

Raw events (tool errors, guard blocks) land in pi's native `sessions/**/*.jsonl` — the audit toolkit derives every signal from there.

Freehand starts with Superbash alone; built-in Bash, read, edit, write, and MCP are disabled by the profile. pidx can activate for history requests, and docheck runs through `npm run doc:check`. The workspace no longer builds or ships the retired file tools or outline.

### Before changing the Pi host version

On macOS, stage a trusted upstream Pi package with its dependencies in a
separate prefix. Do not replace your current installation to stage it.

    npm run pi:upgrade-check -- /path/to/staged/node_modules/@earendil-works/pi-coding-agent

The candidate CLI also runs an isolated script smoke test: the removed selector is not advertised, direct scripts still run through the shell, and a denied call stays denied. No live provider is contacted.

With no path, the check verifies the currently linked version. It creates
a disposable harness snapshot with the candidate's own SDK packages and
a fresh home. It checks the CLI, types, three scripted Superbash-only
read/edit/test workflows, permission gates, shell budgets, recovery
rendering, browser mocks, and pet commands. It does not install packages, call a model, use
your live browser, or replace links. A green run means those checks passed
on this OS and architecture; it is not a guarantee for unrelated behavior.

If it fails, keep the known-good Pi version. If it passes, update Pi using
the same install method, then relink and rerun the preflight:

    npm run link-pi
    npm run pi:upgrade-check

Restart Pi when idle. Keep the old host version available for rollback
until normal usage is verified. On Linux and Windows the macOS scripted
gate is not available.

## Benchmark artifacts

Keep runners, fixtures, reviewed reports, and the small summary files needed
to reproduce or interpret results in Git. Put raw transcripts, scratch
workspaces, and intermediate receipts in an external scratch directory or
the ignored `benchmark/runs/.raw/` directory. Reference the exact test
conditions in the report, but don't commit temporary paths, model transcripts,
or provider credentials. Keep local archives outside the checkout.

## Isolated preview check

After cloning the pinned preview to the separate directory from the
[quick start](../README.md#existing-pi-installation), run these commands from
your shell. Keep its directory separate from your regular Pi profile.

To build that separate checkout, run `sh "$preview/scripts/setup.sh"` after
reviewing the installation notes in the quick start. Setup can use a system package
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
not verify a clean dependency installation or an authenticated first task.

## Runtime environment settings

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
`PI_REASONING_LEVEL`. The [extension guide](../extensions/README.md) covers
additional settings and rule defaults.
