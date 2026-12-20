# Interactive Pi terminal latency

Measured on the same Office Mac with the installed Pi CLI, a real 120-column PTY,
and a scripted in-process provider. Network access was denied. Stock Pi used its
built-in Bash tool; pi-native used the default extension list and Superbash. External
packages and personal configuration were not loaded. Each arm had two warmups and
20 alternating measured launches with fresh homes and a shared temporary cache.

| Phase | Stock Pi median / p95 | pi-native median / p95 |
| --- | ---: | ---: |
| Launch to frame with model footer | 254.80 / 271.07 ms | 301.10 / 313.86 ms |
| Launch to usable prompt | 379.22 / 396.11 ms | 428.69 / 445.92 ms |
| Enter to first visible command output | 52.72 / 55.87 ms | 54.50 / 57.78 ms |
| Enter to verified completion | 252.94 / 256.16 ms | 259.64 / 278.03 ms |

A usable prompt requires interactive session startup and a typed probe echoed
by the editor. The first program output is a marker that appears only after the
shell starts, not part of the prompt or command line. Completion requires both
visible output and the scripted provider's validation of the tool result.
All 40 measured turns passed. Both profiles also passed a 60-column smoke run.

The measured median gap sits mostly before input: **49.47 ms** to a usable
prompt and **1.78 ms** from Enter to the first visible output on this fixture.
The test does not measure the display emulator, an existing tmux session,
or a remote provider. It does not establish a new runtime speedup. Profile
startup and leave the streaming path alone unless a representative command
shows a repeatable regression.

Run with `python3 benchmark/pi-interactive-terminal-latency.py --trials 20`.
[Per-run measurements](pi-interactive-terminal-latency-2026-12-20.json).
