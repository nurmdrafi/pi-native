---
owner: skills/harness-engineer/SKILL.md
---
# Harness portability

- No hardcoded `/bin/sh`: probe (`process.platform !== 'win32' && existsSync('/bin/sh')`), fall back to `PATH` resolution (see `~/.pi/agent/skills/pidoc/scripts/pidoc.mjs`). Windows unsupported, but the health check and Node scripts degrade, never crash.
- `scripts/bootstrap.sh` and `scripts/after-pull.sh`: POSIX `sh`. `pidx`: OS-agnostic Rust (std + mtime, no watchers); store is explicit little-endian — macOS and Linux share one path/format.
- Directory walks sort per directory: Node `readdirSync` sorts (libuv qsort); Rust `read_dir` and shell globs return raw OS order — unsorted ports silently diverge between implementations.
