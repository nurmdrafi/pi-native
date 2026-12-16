---
name: rex-pi
description: Personal Rex rules and overrides for Pi. Use when running rex CLI commands or managing Rex sessions, tabs, panes, or connected Rex apps — apply these rules on top of the guide the installed rex CLI prints. Not a replacement for the auto-managed global rex skill; this is the manually maintained personal copy.
disable-model-invocation: true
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
  `pi` that was suspended (Ctrl+Z) and resumed in the background. Detect it with
  `rex capture -b BLOCK`, then fix that pane by sending the recovery into it,
  since you cannot type there directly: `rex send -b BLOCK 'jobs -l'` followed
  by `rex send-key -b BLOCK enter`, capture again to read the job number, then
  `rex send -b BLOCK 'fg %N'` plus `rex send-key -b BLOCK enter` (`rex send`
  adds no newline). If the display is garbled after `fg`, send
  `stty sane && reset` the same way. Never resume a TUI with `bg` — it stops
  again on the first keystroke read and the message loops. Use `kill %N` only if
  the user agrees to discard the session. A preserved pane (its program exited)
  runs nothing and accepts no input, so check `rex capture` first and don't send
  recovery there. Prevent it: launch TUIs in the foreground, and after Ctrl+Z
  always return with `fg`.
