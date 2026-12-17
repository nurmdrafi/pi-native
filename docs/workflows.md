# Local workflow architecture

One versioned registry serves the terminal, Pi's /workflow command, and model-assisted selection. It is not an extra model, background scheduler, or arbitrary shell executor.

## Routing

| Entry | Who chooses | How it runs |
| --- | --- | --- |
| Terminal or /workflow | Operator names a recipe | The predefined script runs locally, with no model turn. |
| Normal chat | The current model matches the user's task to a recipe | Use the existing shell tool for a matching registered script. The structured selector is opt-in. Do not start a routing model or subagent. |
| No fit, missing scope, or denied | No automatic selection | Continue with the normal authorized tools or ask for missing input. Do not reroute a denial through another entry point. |

Agent entry from any project:

    node "$HOME/.pi/agent/scripts/workflow.mjs" --agent catalog
    node "$HOME/.pi/agent/scripts/workflow.mjs" --agent review summary

Run a recipe directly if the task already matches a known name and inputs. For example, a request for current working-tree counts can go directly to `review summary`. If you know the group but need syntax, use `--agent catalog review` rather than fetching the whole catalog. If the group is unknown, get the full catalog once and reuse it within the task. Pick a recipe only if its purpose, input and output cover the requested deterministic step. For example, review summary inventories the working tree but cannot review code quality. The existing model interprets any result requiring judgment. The handler passes validated arguments to a fixed script, limits time and output, and never falls back to another model or tool. A workflow is not a grant of permission. The agent entry omits operator-only log workflows and is not a substitute for the permission gate.

### Plain-language requests in the Pi terminal

The idle terminal accepts a small set of unambiguous requests before the model starts. Examples: **Count changed files**, **List local workflows**, **Show workflow coverage**, **Validate local skill foo**, **Check staged portability**, **Check the pi-native instruction links**, and **Show token usage for this session**. The last example only reads aggregate totals from the active session; it is not available to model-driven workflow calls. Pi shows the result rather than asking you to select or confirm a recipe. Attached images, RPC or extension submissions, streaming follow-ups, and requests with extra steps pass through as normal. This is not a general-language classifier: commits, edits, pushes, interpretation and ambiguous requests still go to the normal model and permission flow. A matched recipe that fails reports the failure rather than quietly opening a model turn.

Other prompts go to the current Pi model. The existing model can call the script runner without requiring fixed user wording. If explicitly enabled in the tool loadout, `workflow_run` takes the group and arguments. For example, choose group `review` with args `["summary"]` for change counts, or group `check` with args `["staged-whitespace"]` for staged whitespace. Ask the catalog only when uncertain. The tool does not expose history, register new recipes, perform Git writes, or authorize actions. It calls `pibash` through Pi's nested tool API so existing checks apply, and does not retry a blocked call. If the necessary tool is disabled, it fails instead of substituting another transport. Report the result rather than asking the user to choose a recipe.

### Model selection architecture

The structured selector is off by default because the measured ordinary-tool and composition trials did not justify advertising it every turn. Explicitly enable `workflow_run` alongside `pibash` in test or profile tool loadouts to compare it. Do not use a separate tool per recipe or a second model to classify requests. The same model can select a group and validated arguments directly or look up a scoped catalog when it is uncertain. Recipe scripts still own the deterministic work, and the nested shell call goes through the existing permission path. Keep the selector hidden when the shell tool is unavailable.

This design follows [OpenAI’s function-calling guidance](https://developers.openai.com/api/docs/guides/function-calling#best-practices) to keep the initial tool set small and make parameters explicit, and [Anthropic’s tool-use research](https://www.anthropic.com/research/advanced-tool-use) on concise examples and loading detail on demand. [Pi’s extension API](https://docs.earendil.com/pi/latest/extensions#calling-other-tools) provides nested calls through the usual validation and tool hooks. No provider-specific search feature, arbitrary program execution, or new permissions are required. Run `node benchmark/workflow-model-smoke.mjs` to exercise the installed Pi CLI with a scripted local provider. Its six isolated cases cover permission denial, catalog discovery, sequential checks, no workflow, invalid arguments, and omission from the default tool loadout. It checks six nested calls and unchanged Git state in all six cases. This tests the tool contract, not whether a live model chooses correctly from paraphrases. The measured active tool-definition budget was 4,440 of 6,700 characters, up from 3,790 before the selector; characters are not tokens. Measure routing success and end-to-end token use on matched paraphrases before claiming a win.

## Focused patch preview

Use **review summary** for working-tree scope, then **review patch staged PATH** or **review patch unstaged PATH** for a specific relative path in the current working directory. The CLI takes the path as one argument (quote spaces in your shell); Pi's slash command takes the rest of the line as the literal path. A path can name a file or directory. Untracked files are not part of Git's patch.

The workflow stops after 4 KiB of Git output and labels a clipped preview before displaying it. Use it for a narrow question, not as a mandatory step before the full patch. For a review verdict or evidence you already know needs the complete patch, use the normal scoped Git diff directly. See the [offline replay](../benchmark/runs/workflow-patch-replay-home-2026-12-17.md) for both the savings and the extra read when a preview misses.

## What the registry does and does not cover

| Surface | Registry coverage | Boundary |
| --- | --- | --- |
| Agents and prompts | Selected deterministic steps, such as review inventory, staged whitespace, standup collection and release evidence. | Planning, scope decisions, authoring, review verdicts and publishing are not registry jobs. |
| Skills | One local skill manifest can be checked for structure. Some skills point to relevant recipes. | The registry does not load or execute every skill or evaluate its behavior. |
| Tools | Fixed recipes reuse local scripts. The reader can already do literal hits or line windows without a workflow wrapper. | Missing tools, permissions and denials are never overridden by a recipe. |
| Rules | Prompt drift can be checked offline; recipes still use the existing tool permissions. | The registry does not replace or modify permission rules, and a lint pass does not prove semantic compliance. |

List the implemented routes with `node scripts/workflow.mjs catalog`. The agent catalog hides history and backlog routes. Run `/workflow coverage` (or `/workflow coverage review`) to see which repo instructions reference a registered step. Missing references fail the check. Each documented mode also resolves a representative dispatch plan and confirms its script exists; the check does not run recipes or read their input data. An unlinked instruction can still work normally; this is a map, not a quality score. Direct route references and shared helper references are labeled separately. Run `npm run test:workflow` for scoped unit/integration cases and the offline benchmark dry runs. This target expects the repo's installed native reader. On macOS, the separate `benchmark/workflow-no-model.py` checks the real Pi terminal with outbound networking denied.

### Matched routing benchmark

`node benchmark/cli-replay/workflow-intent-luna.mjs --dry-run` runs both tool interfaces offline against identical synthetic data. With explicit GPT Luna approval, pass the installed Pi SDK entry and `--run-approved-luna` instead. Both arms get the same six prompts, three requests per prompt at most, and the same read-only recipe results. The order alternates and each conversation is isolated. The structured arm uses the actual registered selector schema and validator; the benchmark restricts both arms to the same fixed actions. Real Pi hook behavior is covered separately by the offline CLI smoke test.

Report route and answer pass counts, requests, and reported tokens for both arms. Calculate token savings only on pairs where both answers and routes pass and both arms reported usage for every request. This prevents rejected, incomplete, or failed turns from masquerading as token savings. No repository commits or pushes are possible in the benchmark.

The [first matched GPT Luna run](../benchmark/runs/workflow-selector-luna-ab-home-2026-12-17.md) improved results from 4/6 to 6/6 and used 25.4% fewer tokens on the four jointly passing prompts. This is one synthetic run, not a production estimate.

Add `--compare-compact` to compare the original and compact structured declarations using the same fixtures. The compact declaration is 462 serialized bytes, down from 631 (26.8%); bytes are not provider tokens. An unmatched request should skip workflow discovery and take the normal path. Keep workflow use only where it reduces work or improves reliability; compact schema savings and runtime token savings are measured separately.

The [matched compact-selector run](../benchmark/runs/workflow-selector-compact-luna-home-2026-12-17.md) passed 6/6 in both arms and used 55 fewer tokens (1.34%) with the compact declaration. Neither arm used tools when no recipe matched.

Use `--compare-manual` to measure the compact selector against ordinary tools without a workflow. Both arms can run the same ordinary checks; only one also gets the selector. The manual fixture uses [Git's stable porcelain status](https://git-scm.com/docs/git-status#_porcelain_format_version_1), [Git's staged whitespace check](https://git-scm.com/docs/git-diff), and a fixed manifest read. Responses are graded against the same expected outcome and the report distinguishes ordinary calls from recipes. This compares a narrow set of allowlisted checks, not a general shell or all of Pi. Following [task-specific evaluation guidance](https://developers.openai.com/api/docs/guides/evaluation-best-practices), keep correctness separate from token savings.

The [first ordinary-tool run](../benchmark/runs/workflow-ordinary-tools-luna-home-2026-12-17.md) found no jointly passing workflow-applicable pair: compound commands were rejected by the fixture. Its only jointly passing case used no tools, so this run does not establish workflow savings.

The [live composition run](../benchmark/runs/workflow-composition-luna-home-2026-12-17.md) found no complete two-script selection and no token win on the one jointly passing applicable task. The structured selector is retained for targeted testing without advertising it by default.

The [direct-script A/B](../benchmark/runs/workflow-direct-scripts-luna-home-2026-12-17.md) used the same scripts in both arms. Direct calls used 5.8% fewer tokens across the four applicable prompts both passed, but passed 5/6 overall versus 6/6 via the selector. This supports keeping the selector off by default, not deleting the operator registry.

## Where workflows and their data live

| Location | What belongs here |
| --- | --- |
| `scripts/workflow.mjs` | Stable terminal entry point. Pi also exposes /workflow. |
| `scripts/workflows/registry.mjs` | Versioned recipe names, arguments, execution scope and dispatch. |
| `scripts/workflows/` | Workflow-specific code. Reusable standalone utilities stay under scripts/. |
| `agents/`, `prompts/`, `skills/` | Existing custom roles, instructions and judgment. Only point these at workflows for matching deterministic steps. |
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
