# Codex architecture patterns in Pi-native

Codex's App Server separates command acknowledgment from streamed work and gives UI clients structured state. Pi already has a corresponding boundary in its JSONL RPC mode. Use the existing typed `RpcClient` for process startup and command framing. Treat a `started` prompt response as acceptance, `agent_end` as the end of a low-level run, and `agent_settled` as completion after any retries, compaction, or follow-up work. Keep the final `message_end` from the assistant separately from tool and progress events. [Codex App Server](https://learn.chatgpt.com/docs/app-server) · [Public implementation](https://github.com/openai/codex/tree/main/codex-rs/app-server)

Pi-native uses the same boundary for local operator controls. Command handlers read session, permission, worker, or browser state and render it to the operator. Their output stays outside the model context. A draft only reaches the model after the operator submits it. An explicit screenshot attachment goes into the next turn. These paths add no default tool schemas or prompt text.

## Commands

| Command | Behavior |
| --- | --- |
| `/commands [query]` | Searches installed extension commands, prompt templates, and enabled skill commands by name or description. Up/Down selects a row. Enter fills the composer for you to inspect and submit. Browser and worktree commands also have argument completions. |
| `/permissions` | Shows effective gate rules, the current mode, and the latest block from the current run. It is a status view for the existing gate. |
| `/workers` | Shows running and queued project workers, file-scope blockers, and recent outcomes in a read-only modal. It leaves spawn tools in their current state. |
| `/context` | Shows a context-usage bar, compactions, and per-tool retained output size in a read-only modal. Image payloads and provider overhead are outside the tool-output breakdown. |
| `/worktree [list \| add \| open]` | Lists worktrees, creates a new branch and checkout from `HEAD`, or prepares the launch command for an existing checkout. The launch can fork the current conversation through Pi's `--fork` option. |
| `/recall` | Picks a committed Markdown lesson under `.pi/lessons/` in the current Git project. The editor shows the source path and lets you review the draft before placing it in the composer. The selected blob is capped at 4 KB. |
| `/web QUERY` | Drafts one invocation of `/skill:web-search` with direct source links requested. Submit the draft to run it under the existing search skill and credential rules. |
| `/browser pages` and `/browser capture ID [attach]` | List tabs or capture a selected tab through the existing Chrome bridge. For PNGs up to 1 MB, `attach` uses Pi's image resizer with the selected model's limits and offers to queue the resized image for the next prompt. |


## Headless clients

Run `node scripts/pi-exec.mjs -- "Your prompt"` from the target project, using the script's absolute path when outside the agent directory. `--output-schema schema.json` requests JSON and validates the final answer locally. Pi-native checks the schema against JSON Schema 2020-12 by default or draft-07 when declared, before starting Pi. The schema is sent only on explicit request, with an 8 KB limit. Stdout contains the final answer only. Exit code `1` means the run failed, `2` means invalid input or schema, and `3` means invalid final JSON or a schema mismatch. Invalid answers do not trigger a paid repair turn. [Codex non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode) · [Public implementation](https://github.com/openai/codex/tree/main/codex-rs/exec)

Client code can start `RpcClient`, subscribe to events, and submit prompts. `runToFinal` in `scripts/pi-exec.mjs` handles fast completion, handled commands, intermediate answers, and timeout cleanup using that existing interface. Use Pi's RPC commands and records when building richer clients. Pi-native's display-only commands do not require a second protocol.
