# Fast Anything terminal investigation

The Office Mac `dev` baseline was `e2c290e`. Fast Anything `fast_doctor`
confirmed engine 3.1.0 and its installed profiler. No runtime candidate was
changed or accepted in this experiment. Benchmark charts are unchanged.

## Offline profile

Session `mxvp2kxp-f5e26ff9ac` used quick/no-infer and the existing
`benchmark/freehand-process-tree.mjs` SDK fixture for 100 commands of about
4 KB each. A preload supplied `/Users/nur/.pi/agent/bin/superbash`, created a
fresh temporary profile on every execution, and removed only the two clock
fields from the printed receipt. All 100 tool results were validated and
profiled stdout matched. The first exploratory scan failed because the fixture
reused its directory. A second exploratory scan reported a stdout mismatch
from timestamps. Neither was used as performance evidence.

The successful scan measured 8.016 s including profiler overhead. Its internal
probe reported 6.718 s wall, 1.227 s CPU and 198,721,536 bytes peak process RSS.
These are instrumented SDK-process figures, excluding the native child tree,
and are unsuitable for a runtime speedup claim. The largest sampled owned
functions were Superbash registration and environment construction at about
5 ms self time each over the whole run, around 0.1% of sampled wall time.
Module compilation, loader work and I/O dominated active sampled self time.
The fixture intentionally sleeps 40 ms per command. Its provider is local,
credential-free and has `allowModelNetwork: false`.

Fast Anything profiles the SDK process here. This is not the installed CLI's
bundled host or its interactive rendering. The PTY smoke and CLI timing probes
provide separate corroboration. No private Pi imports or source changes were
attempted. The profile does not justify rewriting dispatch or moving startup
work into the first command.

## Normal launcher corroboration

Pi 1.10.0, Node 24.23.0, macOS 26.4.1. The installed and checkout bundled
`cli-runtime.js` have identical SHA256
`9be6705f08effa8b7e8a9ef81a4c6e4ec8f0e1aca458f2c87ced2762a078980f`.
The normal `bin/pi` launcher ran isolated profiles with external packages
omitted and IP networking denied. Two warmups preceded 20 alternating stock
Pi/Bash and configured pi-native/Superbash pairs at 120 columns. The shell
prints a first marker, sleeps 200 ms and prints the verified final marker.

| Phase | Stock median / p95 ms | Native median / p95 ms |
| --- | ---: | ---: |
| Launch to first frame | 297.19 / 445.26 | 314.79 / 640.58 |
| Launch to usable prompt | 418.55 / 559.22 | 440.25 / 802.43 |
| Enter to first output | 52.90 / 84.04 | 55.97 / 103.21 |
| Enter to verified completion | 255.84 / 268.98 | 266.53 / 326.31 |

This batch has substantial scheduling noise. It is a new baseline, not an
improvement over the earlier 429/379 ms baseline. All 40 measured turns passed.
Within-pair native-minus-stock median / p95 deltas were 50.61 / 281.07 ms
for the first frame, 53.83 / 317.47 ms for a usable prompt, 7.37 / 35.93 ms
for first output and 12.20 / 68.77 ms for verified completion.
PI_TIMING from three additional measured pairs through the same launcher
places the extension import/factory work in the startup phase. Those diagnostic
samples include timing output and do not support an uninstrumented speedup.
The earlier three-run isolated Superbash-plus-gate phase probe was exploratory,
used Node 24.3.0, and is excluded from the matched PTY table.

The disposable tmux smoke passed all six scenarios at both 60 and 120 columns,
including streaming, cancel, stable finished elapsed time, errors and Ctrl+O.
The launcher opened a new window on its own socket. No existing session was
accessed. tmux converts the middle dot to DEC alternate-character-set bytes,
so the test reads its rendered pane for text assertions. IP networking remains
denied. Unix sockets are allowed for tmux. The smoke now also requires clean
exit instead of accepting a process that had not exited by the deadline.

Reproduce with Node 24.23.0 first on PATH:

```
/usr/bin/python3 benchmark/pi-interactive-terminal-latency.py --trials 20 --launcher bin/pi
/usr/bin/python3 benchmark/pi-interactive-terminal-smoke.py --tmux
```

[Raw latency samples](pi-fast-terminal-baseline-2026-12-20.json) and
[profile and PI_TIMING receipts](pi-fast-terminal-profile-2026-12-20.json)
are saved separately from the subsequent terminal UX experiment. Full profiler
artifact paths and the exact preload are in the profile receipt. CPU/RSS were
not sampled in the uninstrumented PTY batch. Physical terminal emulator latency,
existing tmux sessions and remote providers were not measured.
