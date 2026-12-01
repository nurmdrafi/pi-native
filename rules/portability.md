# Portability

- Across the codebase, write agent-home paths as `~/.pi/agent/...` in prose and recorded output. In executable code, resolve the home directory at runtime (for example, `"$HOME/.pi/agent/..."` in shell or `join(homedir(), '.pi', 'agent', ...)` in Node); a literal `~` is not expanded by filesystem APIs. Keep paths relative to their repository or skill when that root owns the file.
- No absolute user/machine/device paths anywhere (code, tests, fixtures, docs, generated files, recorded artifacts such as benchmark summaries and workflow/diagram manifests). Derive at runtime (`import.meta.url`, `$HOME`/`env.HOME`, `os.homedir()`, `process.execPath`, argv, `command -v`); tracked files byte-identical on every machine, OS, and device; roots via argv/env, never baked. Recorded output stores repo-relative or `~`-relative paths — never the producing machine's home. Quoting a historical path in prose uses placeholders (`<home>`, `<user>`), never a real username.
- Target: macOS+Linux — portable BSD/GNU subset only; where they differ, branch explicitly.
- No single-quoted `python3 -c` with embedded quotes — use `rg` or a heredoc.
