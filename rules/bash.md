# Shell execution and troubleshooting

- Use `pibash`. Each call starts at the session working directory: activate the declared toolchain and set the working directory in the same call as the command. Non-interactive shells may not load a version manager.
- Bound noisy output without changing the exit status. Save full diagnostics if needed, then inspect a targeted excerpt; do not rerun unchanged commands just to recover output. Do not invoke a missing CLI through `npx` if it may fetch packages.
- Before appending to a line-oriented file, check the final byte and insert a newline if needed. Encode harness lesson records as JSON; inspect the existing schema before appending.
- Use the browser tool, not shell CDP probes, for live Chrome debugging. If a pnpm worktree shares `node_modules` and dependency verification stalls, run from the owning checkout rather than repeatedly invoking the same command.
