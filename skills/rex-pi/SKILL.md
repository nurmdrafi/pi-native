---
name: rex-pi
description: Personal Rex rules and overrides for Pi. Use when running rex CLI commands or managing Rex sessions, tabs, panes, or connected Rex apps — apply these rules on top of the guide the installed rex CLI prints. Not a replacement for the auto-managed global rex skill; this is the manually maintained personal copy.
---

Run `rex __internal skill --feature-session-naming=false` and follow the guide it
prints. The guide comes from the installed Rex CLI, so it describes the commands
available in that version. If the command fails, the installed Rex version
predates the guide: start with `rex whoami --json`, then `rex --help` and
`rex COMMAND --help`.

This copy is personal and manually maintained — the global `rex` skill in
`~/.agents/skills/rex` is managed by `rex skill setup` and may be rewritten by
it. Add personal rules below this line:

- **`zsh: suspended (tty input)` recovery.** This message means a background job
  tried to read the terminal (SIGTTIN) — typically a full-screen TUI such as
  `pi` that was suspended (Ctrl+Z) and resumed in the background. When you see
  it in a pane (`rex capture -b BLOCK`), recover in that shell with `jobs -l`
  then `fg %N`. Never resume a TUI with `bg` — it stops again on the first
  keystroke read and the message loops. If the display is garbled after `fg`,
  run `stty sane && reset`. Use `kill %N` only if the user agrees to discard
  the session. Prevent it: launch TUIs in the foreground, and after Ctrl+Z
  always return with `fg`.
