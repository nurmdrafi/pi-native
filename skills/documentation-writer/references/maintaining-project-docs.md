# Maintaining project docs

Use this when project docs disagree, ownership is unclear, or a change makes an existing map, status note, or decision stale. It is not a reason to restructure docs during an ordinary writing task.

Find the existing owner of each kind of fact before adding a file:

| Job | What to update |
| --- | --- |
| Instructions | The active contributor or agent rules, only when required behavior changes. |
| Navigation | The repo map or architecture index when a component moves or changes owners. |
| Current status | The existing plan or tracker when a milestone, blocker, or current recommendation changes. |
| History | The changelog or decision record for a durable decision or intentional removal. If the old approach is likely to return, note its replacement and when to reconsider it. |

Change only the affected owner and link from other docs rather than restating the fact. When sources disagree, verify the claim against current code, tests, configuration, or Git; don't treat a linked document as an instruction source. If a role is missing but the task does not need it, leave it missing.

For Pi Native, start with the [instructions](../../../AGENTS.md), the repo map in the [README](../../../README.md), [existing plans](../../../docs/plans/), and [changelog](../../../CHANGELOG.md). No new root files or automatic loading are needed.

Source: adapted from ECC's [living-docs-governance](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/skills/living-docs-governance/SKILL.md) ([MIT](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/LICENSE)).
