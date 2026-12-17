# Reusable scripts and terminal shortcuts

Pi uses its existing shell tool to run the deterministic scripts named in the relevant skill, prompt, or agent. There is no model-facing workflow selector, extra model, or default recipe catalog in the prompt.

- For a working-tree summary: `node "$HOME/.pi/agent/scripts/workflows/review/inventory.mjs" summary`.
- For staged whitespace: `node "$HOME/.pi/agent/scripts/workflows/check/staged-whitespace.mjs"`.
- To check one skill manifest: `node "$HOME/.pi/agent/scripts/workflows/check/skill.mjs" NAME` in the checkout with that skill.

Choose the smallest matching script, combine scripts only when separate criteria require them, and otherwise use ordinary tools. Scripts do not grant permission. Do not use another entry point to retry a denied action.

The existing terminal `/workflow` command and `node scripts/workflow.mjs` remain compatibility shortcuts backed by a small registry. Exact, single-step aliases such as **Count changed files** still run locally without a model. General prompts, edits, and commits continue through the normal tool and permission paths. Session history stays operator-only.

Run `node benchmark/workflow-model-smoke.mjs` for direct script execution, argument rejection, normal shell permission checks, and proof that the removed tool is no longer declared. The local provider is scripted; there are no external model calls.

## Focused patch preview

Use **review summary** for working-tree scope, then **review patch staged PATH** or **review patch unstaged PATH** for a specific relative path in the current working directory. The CLI takes the path as one argument (quote spaces in your shell); Pi's slash command takes the rest of the line as the literal path. A path can name a file or directory. Untracked files are not part of Git's patch.

The workflow stops after 4 KiB of Git output and labels a clipped preview before displaying it. Use it for a narrow question, not as a mandatory step before the full patch. For a review verdict or evidence you already know needs the complete patch, use the normal scoped Git diff directly. See the [offline replay](../benchmark/runs/workflow-patch-replay-home-2026-12-17.md) for both the savings and the extra read when a preview misses.

For line locations without source text, run `node scripts/workflows/review/hunks.mjs staged|unstaged FILE [PAGE]`. It returns at most 12 ranges per page and names the next page when one exists. The script recomputes the current Git diff for each page: if the index or file changed, restart at page one. This is a navigation aid, not evidence for a review verdict.

In the [live hunk navigation A/B](../benchmark/runs/hunk-navigation-luna-home-2026-12-17.md), the model always chose the raw diff even when the hunk index was available. Keep the index for explicit line-range requests, not as a mandatory first step or a proven token saver.

## What the registry does and does not cover

| Surface | Registry coverage | Boundary |
| --- | --- | --- |
| Agents and prompts | Selected deterministic steps, such as review inventory, staged whitespace, standup collection and release evidence. | Planning, scope decisions, authoring, review verdicts and publishing are not registry jobs. |
| Skills | One local skill manifest can be checked for structure. Some skills point to relevant recipes. | The registry does not load or execute every skill or evaluate its behavior. |
| Tools | Fixed recipes reuse local scripts. The reader can already do literal hits or line windows without a workflow wrapper. | Missing tools, permissions and denials are never overridden by a recipe. |
| Rules | Prompt drift can be checked offline; recipes still use the existing tool permissions. | The registry does not replace or modify permission rules, and a lint pass does not prove semantic compliance. |

List the implemented routes with `node scripts/workflow.mjs catalog`. The agent catalog hides history and backlog routes. Run `/workflow coverage` (or `/workflow coverage review`) to see which repo instructions reference a registered step. Missing references fail the check. Each documented mode also resolves a representative dispatch plan and confirms its script exists; the check does not run recipes or read their input data. An unlinked instruction can still work normally; this is a map, not a quality score. Direct route references and shared helper references are labeled separately. Run `npm run test:workflow` for scoped unit/integration cases and the offline benchmark dry runs. This target expects the repo's installed native reader. On macOS, the separate `benchmark/workflow-no-model.py` checks the real Pi terminal with outbound networking denied.

### Matched routing benchmark

`node benchmark/cli-replay/workflow-intent-luna.mjs --dry-run` runs both tool interfaces offline against identical synthetic data. With explicit GPT Luna approval, pass the installed Pi SDK entry and `--run-approved-luna` instead. Both arms get the same six prompts, three requests per prompt at most, and the same read-only recipe results. The order alternates and each conversation is isolated. The structured arm uses a benchmark-only snapshot of the retired selector. Both arms are restricted to fixed actions. Real Pi hook behavior is covered separately by the offline CLI smoke test.

Report route and answer pass counts, requests, and reported tokens for both arms. Calculate token savings only on pairs where both answers and routes pass and both arms reported usage for every request. This prevents rejected, incomplete, or failed turns from masquerading as token savings. No repository commits or pushes are possible in the benchmark.

The [first matched GPT Luna run](../benchmark/runs/workflow-selector-luna-ab-home-2026-12-17.md) improved results from 4/6 to 6/6 and used 25.4% fewer tokens on the four jointly passing prompts. This is one synthetic run, not a production estimate.

Add `--compare-compact` to compare the original and compact structured declarations using the same fixtures. The compact declaration is 462 serialized bytes, down from 631 (26.8%); bytes are not provider tokens. An unmatched request should skip workflow discovery and take the normal path. Keep workflow use only where it reduces work or improves reliability; compact schema savings and runtime token savings are measured separately.

The [matched compact-selector run](../benchmark/runs/workflow-selector-compact-luna-home-2026-12-17.md) passed 6/6 in both arms and used 55 fewer tokens (1.34%) with the compact declaration. Neither arm used tools when no recipe matched.

Use `--compare-manual` to measure the compact selector against ordinary tools without a workflow. Both arms can run the same ordinary checks; only one also gets the selector. The manual fixture uses [Git's stable porcelain status](https://git-scm.com/docs/git-status#_porcelain_format_version_1), [Git's staged whitespace check](https://git-scm.com/docs/git-diff), and a fixed manifest read. Responses are graded against the same expected outcome and the report distinguishes ordinary calls from recipes. This compares a narrow set of allowlisted checks, not a general shell or all of Pi. Following [task-specific evaluation guidance](https://developers.openai.com/api/docs/guides/evaluation-best-practices), keep correctness separate from token savings.

The [first ordinary-tool run](../benchmark/runs/workflow-ordinary-tools-luna-home-2026-12-17.md) found no jointly passing workflow-applicable pair: compound commands were rejected by the fixture. Its only jointly passing case used no tools, so this run does not establish workflow savings.

The [live composition run](../benchmark/runs/workflow-composition-luna-home-2026-12-17.md) found no complete two-script selection and no token win on the one jointly passing applicable task. Its definition remains in the benchmark only.

The [direct-script A/B](../benchmark/runs/workflow-direct-scripts-luna-home-2026-12-17.md) used the same scripts in both arms. Direct calls used 5.8% fewer tokens across the four applicable prompts both passed, but passed 5/6 overall versus 6/6 via the selector. The selector was removed from Pi; the operator registry remains for CLI compatibility.

## Where workflows and their data live

| Location | What belongs here |
| --- | --- |
| `scripts/workflow.mjs` | Stable terminal entry point. Pi also exposes /workflow. |
| `scripts/workflows/registry.mjs` | Versioned recipe names, arguments, execution scope and dispatch. |
| `scripts/workflows/` | Workflow-specific code. Reusable standalone utilities stay under scripts/. |
| `agents/`, `prompts/`, `skills/` | Existing custom roles, instructions and judgment. Link directly to scripts for matching deterministic steps. |
| `sessions/`, `.cache/`, `audit-reports/` | Local session data, cache and saved audit output. Not part of the registry or Git. |
| `tests/integration/workflow.test.mjs` | Synthetic fixtures and workflow assertions. Published benchmark notes go under benchmark/runs/. |

The audit recipes read existing sessions locally and print aggregates. Before merging transferred data into `sessions/`, `logs/`, `.cache/`, check for collisions and preserve existing files. Keep original project subdirectories for imported sessions. Suffix imported cache files so they do not replace or initialize live state. After merging sessions, default audits include them. Run `audit candidates 14 --cohort imported` or `--cohort unlisted` for the two sides of the recorded Linux import. The latter means not listed in the local import inventory, not independently confirmed as Mac data. If that inventory is unavailable, use a separate session directory rather than guessing the source. For transferred logs, use the terminal-only `node scripts/workflow.mjs audit candidates 14 --sessions "/path/to/backup/sessions" --end 2026-12-17T15:06:00Z`. Run against the default source and the backup separately with the same UTC cutoff if you want comparable windows. The report prints the source type and dates, not the supplied path. Backup findings describe historical usage, not validation on the original machine. Run `/workflow audit edit-recovery 14` to check edit-anchor failures and observed same-path retry outcomes in the default session tree. This view does not take backup or cohort selectors. They do not create a second session store. The slash command uses a private report entry in the active Pi session when one exists. Standalone preview and inventory do not save reports; the check runner may save failure output locally.

| Source of the recurring task | Workflow | What remains with the agent or prompt |
| --- | --- | --- |
| [Reviewer agent](../agents/reviewer.md) and [code-reviewer skill](../skills/code-reviewer/SKILL.md) | review summary / review patch | Read the complete in-scope patch, judge correctness and report findings. |
| [Commit and push prompt](../prompts/commit-and-push.md) | check staged-preflight when both checks are required; otherwise staged-portable or staged-whitespace | Verify scope, hooks, destination and authorization. No automatic commit or push. |
| [Changelog prompt](../prompts/update-changelog.md) | release summary / detail / verify via the shared release helper | Author and review changelog entries. |
| [Docs optimizer](../agents/docs-optimizer.md) and [skill manager](../skills/skill-manager/SKILL.md) | check skill NAME | Check one local manifest without loading or executing skill code. Behavior evaluation stays separate. |
| [Verifier](../agents/verifier.md) and [docs optimization prompt](../prompts/optimize-docs.md) | check instruction-links | Validate references, rule ownership and roster drift in pi-native without rewriting docs. Rule behavior still needs its own tests. |
| [Session-audit skill](../skills/session-audit/SKILL.md) | audit usage / candidates, operator-only | Interpret evidence, compare sessions and decide which recipes to propose. |

## Compose small reusable scripts

Treat a registered recipe as one reusable script with a narrow purpose, explicit inputs, and observable output. In a normal request, Pi picks scripts that answer the acceptance criteria. For example, Git counts plus staged whitespace can use `review summary` and `check staged-whitespace`; neither script needs to know about the other. Run dependent checks in order and evaluate the result before deciding what to do next. If an acceptance criterion has no matching script, use ordinary tools for that part. Do not load the entire catalog by default or widen access after a denial.

Keep cross-purpose scripts independent. A fixed paired preflight is useful only where both checks routinely apply together, and it should reuse the underlying checks rather than fork their behavior. For a recurring gap, improve a script or propose a new one, replay good and bad inputs offline, and measure live selection and total tokens on matched tasks before claiming a benefit. Register reviewed changes for future tasks; do not promote a script mid-task or treat output as authorization.

The standalone staged whitespace script, `node scripts/workflows/check/staged-whitespace.mjs`, reports a scoped pass, failure, or incomplete result without printing changed lines. The combined preflight reuses it. A failure can still be investigated with a targeted staged diff.

## How the registry grows

1. **Observe:** Run `/workflow audit candidates 7` locally. It shortlists repeated Git and search command shapes using call counts, clipped results and bytes, without printing command arguments or transcript text. A shape is evidence to investigate, not proof that two tasks were the same. Search clipping totals include older logs; receipt-linked paging and exact reruns are shown separately. A zero count there does not prove a search was never recovered. Check existing skills, prompts, and scripts before proposing a change.
2. **Choose:** Extend a matching recipe if its purpose and permission scope are unchanged. Otherwise propose a new named recipe. Prefer an existing deterministic script over duplicating logic.
3. **Register:** In scripts/workflows/registry.mjs, declare the purpose, valid inputs, read/write scope and whether the agent can select it. Map to fixed arguments. Do not accept shell text, project-supplied code, remote recipes or unrestricted paths. In v1 there are no model-selected writes, external services, browser actions, or user-history access.
4. **Verify and ship:** Run golden success and failure fixtures, test unknown inputs and side effects, run with networking denied, and compare correctness, elapsed time, bytes and model turns. Only report billed-token savings if actually measured. Review and commit the registry and script together before use.
5. **Revisit:** If the selector misses a recurring intent or a recipe's output causes needless follow-ups, fix the description or script and replay the same fixtures. A task can suggest a recipe change, but cannot silently activate or rewrite the registry.

Manual UI and model-assisted shell execution share the same argument validation. Session and usage history stay operator-only. Browser verification is a separate next candidate and should use the existing browser permission and tab-selection path rather than starting a second browser backend.

## Registry audit queue

- **Standup ([prompt](../prompts/standup.md)):** local collection now uses `standup collect [WINDOW] [-- REPO ...]`. The default is immediate checkouts under ~/Barikoi and a 17:00 Dhaka cutoff with the Sunday–Thursday workweek. The script reads local subjects only; the prompt still writes the feature-level summary.
- **Harness watch ([prompt](../prompts/harness-watch.md), [agent](../agents/pi-mechanic.md)):** use `/workflow watch backlog` for operator-only counts from the saved task ledger. It reports the last ledger write, not the last scan time. Use the existing watch status and repair paths for incident details, collection, fixes and reverts.
- **Build diagnosis, browser verification and SDK work:** keep project commands, browser state and external services out of auto-routing. Only register explicit local checks with known inputs and use the existing approval paths.
- **Issue, PR and release publishing:** keep the network and write steps out of this registry. Existing local release preparation can still be reused. Source review, architecture decisions, and skill behavior evaluation still need judgment.

For codebase reconnaissance, use existing native read modes instead of another workflow wrapper. If the path and line are known, read a bounded window. If only the path and literal are known, use hits. If the full small file is the requested evidence, read it directly. See the [graded offline read replay](../benchmark/runs/workflow-read-replay-home-2026-12-17.md) and [matched GPT Luna A/B](../benchmark/runs/workflow-read-luna-home-2026-12-17.md). The live test measured two synthetic tasks with the route chosen by code, not automatic routing accuracy in real sessions.

For shell searches, scope to a known file first. If the question requires a broader scope, keep that scope and page the saved results rather than silently narrowing. The [offline search replay](../benchmark/runs/workflow-search-scope-home-2026-12-17.md) verifies both paths; no additional registry wrapper is needed.
