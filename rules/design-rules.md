---
owner: skills/harness-engineer/SKILL.md
---
# Design rules and context policy

## Always-on content test
Keep only obligations that change the next action in the global instructions. Put task-specific references behind a decision that needs them. A routing cue is useful; an inventory of commands is not. Keep permanent behavior in the global instructions, not optional skills. Reuse existing harness features rather than adding a permanent skill for an occasional workflow.

## Context layers
Pi supplies system instructions and active tools. Global and project instructions contribute to the prefix. The agent directory is also this checkout. Its `AGENTS.md` loads everywhere. Keep checkout-only instructions in the manual `/skill:harness-engineer` workflow rather than asking the model to recognize the checkout from global instructions. Keep prefix material stable; start a fresh session after editing it.

## Load gates
- Keep safety, trust, and approval requirements always on. Route optional rules and docs by the next task decision: a commit guide when preparing a commit, not when starting a bug fix. Read the matching section; don't inject a catalog or batch of references. Apply the same rule to skill references.
- Keep skills explicit-only. Use `disable-model-invocation: true` for shipped skills. For third-party packages that advertise skills, filter those skills in settings rather than editing installed copies. See [Skills](../docs/skills.md).
- Keep optional tools registered with `defaultActive: false`. See [native-tool measurement](../docs/native-tools.md#rust-tool-optimization-workflow).
- Optional content that was read can remain in conversation history. Start a fresh session to isolate an unrelated task.

## Verify
`npm run context:check` checks the global instruction budget, global system additions, default tool definitions, and the skill catalog rendered by Pi from the harness directory. It makes no model calls and does not install missing packages; project overrides outside the harness directory are out of scope. See the [harness-engineer skill](../skills/harness-engineer/SKILL.md#context-and-verification) before raising a ceiling.
