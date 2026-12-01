# Design rules and context policy

## Always-on content test
Keep only obligations that change the next action in the global instructions. Put task-specific references behind a decision that needs them. A routing cue is useful; an inventory of commands is not. Keep permanent behavior in the global instructions, not optional skills. Reuse existing harness features rather than adding a permanent skill for an occasional workflow.

## Context layers
Pi supplies system instructions and active tools. Global and project instructions contribute to the prefix; eligible skills contribute discovery metadata, not their bodies. For eligibility see [Skills](../docs/skills.md). Keep prefix material stable within a session; start fresh after changing it. On-demand references cost context only when read. pi-native rules and docs (this repo's maintenance, ship, build and budget) load only when the cwd is under `~/.pi/agent`: the global `AGENTS.md` carries no harness cue, and `~/.pi/AGENTS.md` (a symlink to `rules/harness-repo.md`) rides pi's ancestor-context walk. For native-tool optimization see [the measurement workflow](../docs/rust-tools-optimization.md).
