# Pi Native structure plan

**Status:** Structure changes in place. Gortex was trialed and not adopted.

## Decision

Keep the current layout. [ECC](https://github.com/affaan-m/ECC/tree/4adeee6732a1) separates reusable rules, skills, and agents from host-specific adapters and their tests. Borrow that boundary, not the multi-host directory tree. Pi is this repo's only host: `extensions/` integrates with it, `rust-tools/` contains native implementations, `dashboard/` is a separate app, and `skills/` and `docs/` hold task-specific material. Browse ECC manually when a specific pattern is useful; do not install or wire it into Pi.

## Sequence

1. **Remove leftover ECC wiring.** The package is already uninstalled. Remove the [local hook toggle](../../extensions/ecc-session/index.ts), its [dedicated test](../../tests/extensions/ecc-session.test.mjs), and the ECC entry under `extensionChangelogVersions` in [settings.json](../../settings.json). The toggle does not inject rules itself; it sets a flag for the removed package. Verify in a fresh Pi session that the package and `/ecc-session` are absent and unrelated settings are unchanged.
2. **Improve navigation without moving runtime code.** Add a short repository map to the [README architecture section](../../README.md#architecture). Point contributors to runtime code, the relevant tests, and benchmarks. Keep task-specific guidance out of always-loaded instructions and link to existing docs rather than repeating them.
3. **Clarify where benchmarks belong.** [Package scripts](../../package.json) currently run performance tools from both `tests/tools/bench/` and [`benchmark/`](../../benchmark/README.md). Inventory script, test, docs, and CI references before moving anything. When a suite is next changed, move its standalone performance runner to `benchmark/` if that makes it easier to find; keep CI assertions in `tests/`. Preserve historical results and update references in the same change. No bulk migration.
4. **Adapt selected ECC skills and agents.** Apply the docs pattern while writing the repo map. Trial the benchmark method on the next measured harness change and the test-review checklist on one representative diff.
5. **Evaluate Gortex separately.** Run the isolated CLI trial below only after approval. The structure work does not depend on it.

## Verification

- A fresh `pi --mode rpc --no-session` listed no `/ecc-session`; `pi list` reported no packages. Comparing parsed settings against the previous revision showed only ECC entries removed.
- The benchmark entry points remain in [package scripts](../../package.json) and [the test index](../../tests/README.md). The reference inventory included tests, docs, and CI; no runner moved. The experiment method is ready for the next measured change.
- Manual reviewer dry run on `b67023a` (Piwrite title): registration alone does not assert the visible title; the frame comparisons and title test do. The checklist flags the registration-only comparison and accepts the actual coverage. Both renderer suites passed (24 tests).

## ECC: what to borrow

The session audit showed recurring documentation, test, and diff-review work. **Adopt the docs pattern first.** Trial the test-review checklist in the existing reviewer on a known coverage gap and a covered comparison case; keep it only if it distinguishes the two. Use the benchmark method on the next measured optimization, not as a standalone migration. Keep the incident, MCP, and silent-failure resources as manual references. None warrants copying an entire skill or agent.

### Adoption record

The [upstream checkout](https://github.com/affaan-m/ECC/tree/4adeee6732a12d1540f49a4d50a38ce8c97f9a53) is a detached sibling at `~/.pi/ECC`. The root [MIT license](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/LICENSE) credits Affaan Mustafa. The changes below are local prose adaptations, not copied upstream files. They require no new dependencies, packages, hooks, or MCP integrations.

Aggregate evidence from 983 session extracts: 19 loaded the documentation writer; 327 recorded edits targeting an AGENTS, README, or CHANGELOG Markdown path. A shell-command keyword scan found 17 sessions mentioning silent failures, swallowed errors, fail-open/closed, terminal failure, or empty success. These are indicators of recurring work, not defect counts. The same scan found too little MCP review activity (four sessions matching MCP config/dependency terms across command or path fields). Database migration mentions did not resolve to migration-source targets.

- **Adapted** `living-docs-governance` as a [maintenance reference](../../skills/documentation-writer/references/maintaining-project-docs.md) routed by [documentation-writer](../../skills/documentation-writer/SKILL.md). It fills the gap between writing a good document and knowing which existing document owns a fact. The README map already exists; no new root docs or docs-governance router.
- **Adapted** `silent-failure-hunter` as a caller-visible failure check in the [existing reviewer](../../agents/reviewer.md). This adds a review lens, not another review route or the upstream tool and model configuration. The same reviewer already has the `pr-test-analyzer` assertion-mapping check; no second import.
- **Skipped** incident debugging, generic review, and verification duplicates. Keep MCP review as a manual reference, and defer database migrations until the evidence shows actual migration work. Benchmark and Rust work are outside this adoption pass.

### Skills

| ECC skill | Fit and destination |
| --- | --- |
| [`living-docs-governance`](https://github.com/affaan-m/ECC/blob/4adeee6732a1/skills/living-docs-governance/SKILL.md) | **Adapted.** The maintenance reference routes changes to the existing instructions, map, status, and history. |
| [`benchmark-optimization-loop`](https://github.com/affaan-m/ECC/blob/4adeee6732a1/skills/benchmark-optimization-loop/SKILL.md) | **Trial in the [benchmark workflow](../../benchmark/README.md).** The existing runner executes frozen cases; borrow the experiment design: write down the objective, independent expected result, and run budget before trying one change at a time. On the next native-tool optimization, reproduce the baseline and candidate under the same conditions. Reject speed gains that break output parity. |
| [`agent-introspection-debugging`](https://github.com/affaan-m/ECC/blob/4adeee6732a1/skills/agent-introspection-debugging/SKILL.md) | **Manual incident reference.** On a repeated failure, capture the goal, last good step, first failure, and smallest repro before retrying. Use the existing [harness incident workflow](../harness-watch.md) and session index rather than introducing another diagnostic skill. |
| [`mcp-dependency-review`](https://github.com/affaan-m/ECC/blob/4adeee6732a1/skills/mcp-dependency-review/SKILL.md) | **Manual integration reference.** When reviewing MCP configuration, inspect whether package or image references can change without another review. Do not run the server to classify a reference. |

### Agents

| ECC agent | Fit and destination |
| --- | --- |
| [`pr-test-analyzer`](https://github.com/affaan-m/ECC/blob/4adeee6732a1/agents/pr-test-analyzer.md) | **Adapt in the [existing reviewer](../../agents/reviewer.md).** Map changed behavior to test assertions and flag consequential gaps, including failure paths. Keep the checklist item only if it catches a known gap on a representative diff without flagging covered behavior. |
| [`silent-failure-hunter`](https://github.com/affaan-m/ECC/blob/4adeee6732a1/agents/silent-failure-hunter.md) | **Adapted in the [existing reviewer](../../agents/reviewer.md).** Trace whether the caller can distinguish terminal failure from successful empty output. No separate agent. |

Do not import ECC's generic TDD, verification, build-resolver, or harness-optimizer resources; Pi Native already has owners for those jobs. No skill or agent needs a wholesale copy for these steps. Do not register ECC as a package or enable its hooks, rules, or skills.

## Gortex: trial before adoption

**Result:** Cosign verified `v0.64.11` for Linux amd64. The isolated, clean checkout at `bf770ab` exceeded the agreed 1 GiB limit during indexing: Gortex reported about 2.35 GiB peak RSS, even though the trial requested a 1 GiB systemd scope limit. The run timed out before the caller comparisons. The daemon was stopped; no Pi package, settings, hooks, or MCP integration were changed.

**macOS retest (2026-11-29):** Cosign and SHA-256 verified `v0.64.11` for Darwin arm64. One cold run on a clean checkout of `028ee95` (1,473 tracked files) crossed the 1 GiB stop threshold 1.51 s into indexing. At the stop sample, combined process RSS was 1,031 MiB (daemon: 1,001 MiB), sampled at roughly 100 ms intervals rather than hard-limited. The daemon and CLI exited, and Pi settings were unchanged. None of the four planned TypeScript and Rust caller comparisons ran. Do not adopt under this budget: startup cost exceeded the limit, and query usefulness remains unmeasured.

**Adoption trial (2026-11-29, macOS arm64):** Run per the steps below with a 3 GiB combined-RSS kill and a 10 minute cold-index limit: manual CLI only, state redirected to a scratch home, detached `git worktree` checkout of `028ee95` (1,473 files). Cosign and SHA-256 verified `v0.64.11`, still the latest release. Cold index settled in 31.5 s; peak combined RSS 1,242 MiB (daemon plus one short-lived child) 30.7 s in, above 1 GiB from 3 s, never above 2 GiB; about 375 MiB resident while serving queries; 46,367 nodes, 285,191 edges. Six caller tasks (two Rust, four TypeScript) scored against `rg` call sites verified by reading: Rust found every caller (9 of 9, including in-file test modules) with no spurious edges; TypeScript found every production caller (6 of 6) but none of the 18 callers in `tests/*.test.ts`: those calls exist only as `text_matched` edges that the default tier hides (see the follow-up below); one `ReturnType<typeof fn>` type reference was reported as a call. Both approaches answered in under a second, so time to a verified answer did not improve. Decision: do not adopt; `rg` with `piread` remains the caller-tracing path. Pi settings, hooks, and the repository were verified unchanged; the daemon was stopped and the worktree removed.

**Follow-up investigation (2026-11-29):** On a fully resolved cold graph, calls inside anonymous `pi.on(...)` handlers in extension code are attributed to the module node with exact lines (3 of 3), so the hidden test callers are a tier problem, not a missing-node problem: `tests/` to `extensions/` calls stay `text_matched` and the default tier suppresses them (upstream issue 848, open since 2026-10-01, no fixing commit on `main`, which is 2,953 commits ahead of the release). Only the MCP `relations` tool with `min_tier: text_matched` shows them; the CLI has no flag or config for it. Token check on the same graph: callers with enclosing function names cost 439 B in one call against 1,056 B in two `rg` calls; a two-hop caller list cost 405 B in one call against 1,343 B in three; single-hop filtered lookups are byte-identical to `rg`; JSON output is 7 KB or more and over the 2 KB cap. Reliability: a warm restart on an unchanged checkout is faithful (287,728 edges in 2 s, 222 MiB), but a checkout recreated at the same path leaves the daemon serving a stale snapshot (`census_noop`, 246,854 edges, callers silently missing) until a full re-track. Cold peak this run 1,321 MiB.

[Gortex](https://github.com/zzet/gortex/tree/69d71d89b489) provides indexed callers, dependencies, and cross-repo relationships. `rg`, `outline`, and `piread` already cover routine navigation. The added value would be faster, accurate answers to recurring call-graph questions, not smaller output alone.

Do not adopt Gortex as a project dependency, Pi package, or MCP server. The steps below remain the procedure to repeat if a future release attributes calls made inside anonymous callbacks; agree on time and memory budgets first.

1. Verify a pinned release using the [upstream release instructions](https://github.com/zzet/gortex/blob/69d71d89b489/docs/installation.md#verifying-releases-supply-chain-security). Use the [CLI](https://github.com/zzet/gortex/blob/69d71d89b489/docs/cli.md#query-subcommands) against a clean temporary checkout with isolated state. Skip `gortex install` and `gortex init`: the [Pi adapter](https://github.com/zzet/gortex/blob/69d71d89b489/docs/agents.md#L49) writes Pi settings. Do not enable MCP, hooks, or hosted services for the trial. Isolation that worked: run the binary from a scratch directory with `HOME` pointed at a scratch home and `gortex daemon start --backend-path <scratch>/store.sqlite`; socket, config, and cache then stay under that home. `GORTEX_DAEMON_MEMLIMIT` is only a soft garbage-collection target that the cold-index window raises, so keep an external RSS kill for the budget.
2. Pick at least four representative caller or dependency tasks spanning TypeScript and Rust. Run both approaches against the same revision and verify answers against source. Record missed and spurious callers, time to a verified answer, cold indexing time, and daemon memory use. Include a cross-repo case only if it reflects real work.
3. Keep it as a manual CLI only if it improves time to a verified answer on most tasks without missing known callers and its overhead is acceptable. Record the decision, stop the trial daemon, and verify Pi settings and hooks are unchanged. Graph results never replace required source reads or permission checks.
