# Local workflow architecture

One versioned registry serves the terminal, Pi's /workflow command, and model-assisted selection. It is not an extra model, background scheduler, or arbitrary shell executor.

## Routing

| Entry | Who chooses | How it runs |
| --- | --- | --- |
| Terminal or /workflow | Operator names a recipe | The predefined script runs locally, with no model turn. |
| Normal chat | The current model matches the user's task to a recipe | Use the existing approved shell tool to run the agent catalog and the chosen recipe. Do not start a routing model or subagent. |
| No fit, missing scope, or denied | No automatic selection | Continue with the normal authorized tools or ask for missing input. Do not reroute a denial through another entry point. |

Agent entry from any project:

    node "$HOME/.pi/agent/scripts/workflow.mjs" --agent catalog
    node "$HOME/.pi/agent/scripts/workflow.mjs" --agent review summary

Run a recipe directly if the task already matches a known name and inputs. For example, a request for current working-tree counts can go directly to `review summary`. If you know the group but need syntax, use `--agent catalog review` rather than fetching the whole catalog. If the group is unknown, get the full catalog once and reuse it within the task. Pick a recipe only if its purpose, input and output cover the requested deterministic step. For example, review summary inventories the working tree but cannot review code quality. The existing model interprets any result requiring judgment. The handler passes validated arguments to a fixed script, limits time and output, and never falls back to another model or tool. A workflow is not a grant of permission. The agent entry omits operator-only log workflows and is not a substitute for the permission gate.

## Focused patch preview

Use **review summary** for working-tree scope, then **review patch staged PATH** or **review patch unstaged PATH** for a specific relative path in the current working directory. The CLI takes the path as one argument (quote spaces in your shell); Pi's slash command takes the rest of the line as the literal path. A path can name a file or directory. Untracked files are not part of Git's patch.

The workflow stops after 4 KiB of Git output and labels a clipped preview before displaying it. It cannot substitute for a full diff. Use the normal Git diff through your authorized tools for the complete staged or unstaged patch.

## How the registry grows

1. **Observe:** Run `/workflow audit candidates 7` locally. It shortlists repeated Git and search command shapes using call counts, clipped results and bytes, without printing command arguments or transcript text. A shape is evidence to investigate, not proof that two tasks were the same. Check existing skills, prompts, and scripts before proposing a change.
2. **Choose:** Extend a matching recipe if its purpose and permission scope are unchanged. Otherwise propose a new named recipe. Prefer an existing deterministic script over duplicating logic.
3. **Register:** In scripts/workflow-registry.mjs, declare the purpose, valid inputs, read/write scope and whether the agent can select it. Map to fixed arguments. Do not accept shell text, project-supplied code, remote recipes or unrestricted paths. In v1 there are no model-selected writes, external services, browser actions, or user-history access.
4. **Verify and ship:** Run golden success and failure fixtures, test unknown inputs and side effects, run with networking denied, and compare correctness, elapsed time, bytes and model turns. Only report billed-token savings if actually measured. Review and commit the registry and script together before use.
5. **Revisit:** If the selector misses a recurring intent or a recipe's output causes needless follow-ups, fix the description or script and replay the same fixtures. A task can suggest a recipe change, but cannot silently activate or rewrite the registry.

Manual UI and model-assisted shell execution share the same argument validation. Session and usage history stay operator-only. Browser verification is a separate next candidate and should use the existing browser permission and tab-selection path rather than starting a second browser backend.
