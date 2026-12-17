# Trim recurring shell-tool prose

Installed Pi 1.10.0 and Node 24.3.0 on the Office Mac. Measured the first
persisted system message and tool definitions from the same credential-free
scratch profile, using the scripted local provider. Reproduce the current
prefix with `node tests/tools/bench/startup-prefix.mjs`.

| Component | Before | After |
| --- | ---: | ---: |
| Rules | 1,232 B | 1,189 B |
| Shell tool entry | 522 B | 454 B |
| Total prefix | 10,981 B | 10,870 B |

The change removes a redundant tool-selection instruction and an internal
buffer limit that the model does not control. The model-facing preview cap,
saved-output recovery, and no-replay guidance remain. Four active tools
and their parameter schemas matched exactly. Other prompt sections were
unchanged. This is 111 fewer serialized bytes (1.0%) in this prefix,
not a measurement of billed input or cached tokens.

All three network-denied scripted bugfix tasks passed; shell parity,
startup-prefix unit tests, prompt audit, and TypeScript passed. These
scripted tasks check tool behavior, not model adherence. No external
model call was needed.
