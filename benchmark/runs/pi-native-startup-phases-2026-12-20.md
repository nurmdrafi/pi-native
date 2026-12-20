# Pi Native phase attribution on macOS

Two serial batches on the Office Mac used the installed Superbash binary,
fresh profiles, warm per-arm temporary caches, and a loopback-only mock.
A warmup preceded five measured runs for each arm in each batch.
All 5,000 scripted tool results were verified. The extension exclusions
applied to disposable profiles only.

| Profile | First request A / B | Request replay A / B | Wall A / B |
| --- | ---: | ---: | ---: |
| Stock Pi | 242.9 ms / 237.5 ms | 1,031.7 ms / 1,011.9 ms | 1,349.1 ms / 1,346.3 ms |
| Pi Native | 305.3 ms / 306.0 ms | 1,052.3 ms / 1,010.0 ms | 1,445.4 ms / 1,349.2 ms |
| Superbash only | 312.8 ms / 281.3 ms | 1,046.8 ms / 1,020.3 ms | 1,456.0 ms / 1,356.2 ms |
| Pi Native without browser extension | 303.9 ms / 288.2 ms | 1,090.7 ms / 1,003.7 ms | 1,454.0 ms / 1,344.9 ms |
| Pi Native without pet extension | 304.3 ms / 286.0 ms | 1,061.4 ms / 1,056.2 ms | 1,448.5 ms / 1,452.0 ms |

The first mock request arrived 62.4 ms and 68.5 ms later in Pi Native.
The 100-tool request replay was 20.6 ms slower in A and 1.9 ms faster in B.
This places the repeatable difference before the first request, not in
the command loop. That interval also includes configuration and prompt
setup, not just extension loading. None of the exclusions delivered a
consistent end-to-end win over Pi Native, so defaults were unchanged.

Wall time uses polling at 100 ms intervals and has exit-observation
jitter. The first and last request timestamps come from the mock server.
These are medians within each phase, not components to add across rows.
No live model or latency claim is implied.

Run the offline comparison with the documented runner:

```sh
python3 benchmark/pi-native-harness-compare.py --trials 5 --arms stock native superbash-only native-minus-chrome-devtools-mcp native-minus-pet
```

[Per-run receipts](pi-native-startup-phases-2026-12-20.json) · [Earlier matched three-harness replay](pi-native-harness-comparison-2026-12-20.md).
