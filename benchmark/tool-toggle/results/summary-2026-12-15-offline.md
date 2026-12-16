# Tool toggle cache audit — offline preflight (R5, F5/F9)

Measured source revision: `0a787e8ae1f2c1c18e960061880918a7900a7928`. Objective: distinguish the schema changes caused by the existing opt-in toggles from any provider-side cache effect. No production changes. The offline expected result was fixed-control stability at all three steps and equality between the control and toggle arm before activation and after withdrawal.

## Observed offline

- `extensions/pidx/index.ts:166,302`: `pidx` defaults inactive. The setter adds/removes only `pidx` while preserving the order of existing tools.
- `extensions/chrome-devtools-mcp/index.ts:47,272,296`: top-level `browser` defaults inactive unless `BROWSER_TOOL=1`; children are exempt from the startup gate. The on/off handler changed only `browser`; its off-path release was stubbed.
- `extensions/subagents/index.ts:234,247,4554,4886,5045,5139,5222,5231`: the top-level startup gate honors `PI_SUBAGENTS=1`; children are exempt and remain subject to the parent tool allowlist. The runtime toggle adds/removes, in order, `subagent`, `subagent_message`, and `subagents_list`. `subagent_control` shares the startup gate but is outside the toggle list. This is existing behavior, not a proposed change.
- Source diff against `dd323e8` was empty for these extensions, `extensions/handoff`, and `extensions/permission-gate`. No default, approval, or sandbox behavior was changed. The sandbox and approval flows were not exercised live.

The handler check evaluated the four activation sites with a stub `ExtensionAPI` (ordered active-tool array, no-op notifications, stubbed browser release). Each of the three on/off sequences added only the expected tool names, was idempotent on a repeated `on`, and restored the original array. No tool `execute` handler ran.

Separately, the signature check extracted each toggled definition's `name`, `description`, and TypeBox `parameters`. It appended those descriptors in handler order to the same inert synthetic schema and hashed the JSON array with SHA-256. Browser paths in descriptions used the same `<agent-home>` placeholder. Values below are 16-character prefixes of local digests, not provider request fingerprints.

| Arm | Before | Middle | After |
| --- | --- | --- | --- |
| Fixed control | `9031ba99f4a4a2e7` | `9031ba99f4a4a2e7` | `9031ba99f4a4a2e7` |
| `pidx` | `9031ba99f4a4a2e7` | `3aec434e9a4e5d7d` | `9031ba99f4a4a2e7` |
| `browser` | `9031ba99f4a4a2e7` | `8a868f6647f6f441` | `9031ba99f4a4a2e7` |
| Subagent toggle list | `9031ba99f4a4a2e7` | `6cdc10610121af96` | `9031ba99f4a4a2e7` |

The ad hoc extraction initially hit a missing TypeScript compiler API, then TypeScript syntax in a subagent renderer; evaluating the extracted declarations with type stripping resolved the latter. These were local harness errors, not provider errors.

## Pending provider measurement

Trial override: `openai-codex/gpt-6-luna`, medium reasoning. Approved maximum: 54 requests, included quota only, no overage. No calls were made because quota-only behavior on the account/route was not verified. Provider-reported input tokens, cache reads, and errors are **not measured**, not zero. The local signatures do not prove provider serialization order, cache hits, or savings.

When a quota-only route is verified: for each toggle, run three fresh fixed-control sessions and three fresh toggle sessions, three requests per session (before/on/off or three unchanged control requests). Interleave the arms in the same week with matched provider, effort, prompt data and starting loadout on one revision. Capture ordered provider-bound schema signatures, input and cache-read usage, and errors. Keep executions inert; stop on quota or unexpected execution and do not retry. Missing usage stays missing. Keep the toggles; no cache recommendation until these measurements exist.

F9: `extensions/handoff/index.ts:180–199` requests a one-off completion with `cacheRetention: "none"`; the local path consumes stop reason and text without explicitly attributing usage. This does not establish whether upstream counts the completion. Attribution is still open; no telemetry changes.

## Separate owner report, not part of R5

Completed subagent tasks can reportedly be reassigned to a new agent, and inter-agent communication can get stuck in a loop. Not reproduced or diagnosed here. The preflight launched no children and sent no agent messages.
