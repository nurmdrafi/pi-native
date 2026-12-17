# Oh My Pi edit-recovery comparison: frozen first arm

For the completed release comparison, see [both measured arms](edit-recovery-omp-2026-12-16.md).

This is a provider-free **registered-tool** experiment, not a competitive ranking. On macOS arm64, run the Pi Native arm with the local Pi package and fresh `piread` and `piedit` builds reachable through `PI_READ_BIN` / `PI_EDIT_BIN` (or the installed native binaries):

```sh
node benchmark/edit-recovery/competitor-native.mjs 60
```

| Fixture | Pi Native verified | Calls | Returned text, median bytes | p50 / p95, ms |
| --- | ---: | ---: | ---: | ---: |
| Exact control | 60/60 | 2 | 124 | 0.163 / 0.303 |
| Stale target value | 60/60 | 4 | 411 | 0.413 / 0.926 |
| Stale target after an inserted line | 60/60 | 4 | 435 | 0.418 / 0.720 |
| Stale target, UTF-8 context and CRLF | 60/60 | 4 | 457 | 0.418 / 0.661 |

Each trial reads before attempting the edit. For stale cases, the driver updates the synthetic file between read and edit, checks that the rejected edit made no byte change, rereads, retries, and checks exact final bytes. Measurements start after writing the initial fixture; elapsed time includes the synthetic intervening write and intermediate rejection check. Returned text includes initial read, errors, rereads and success text, not tokens, hidden tool metadata, or prompts. Both recovery arms must use the same reread policy; this one mandates a fresh read rather than using possible edit diagnostics as a substitute.

## Resume with official Oh My Pi

Pinned revision: [`1cb5810ca873339bbcba13b5f65726fa48555830`](https://github.com/can1357/oh-my-pi/commit/1cb5810ca873339bbcba13b5f65726fa48555830). Its [edit documentation](https://github.com/can1357/oh-my-pi/blob/1cb5810ca873339bbcba13b5f65726fa48555830/docs/tools/edit.md) defines model-dependent edit modes and safe stale-tag recovery. The [registered edit tool](https://github.com/can1357/oh-my-pi/blob/1cb5810ca873339bbcba13b5f65726fa48555830/packages/coding-agent/src/edit/index.ts) imports the native bridge and filesystem, LSP, and approval/session code. The [Rust engine manifest](https://github.com/can1357/oh-my-pi/blob/1cb5810ca873339bbcba13b5f65726fa48555830/crates/edit/Cargo.toml) depends on other workspace packages. Neither the Oh My Pi CLI nor Bun was available for this run; no upstream package or build script was executed.

- Reuse the exported byte fixtures and `verifyCase(fixture, disk, adapter)` from `competitor-fixtures.mjs`. Each arm runs on its own disposable files and observes only the target it reads. The adapter must return `{ok, text, handle}` from the official read, and `{ok, text}` from the official edit, where text is what the tool exposes and the opaque handle comes only from the latest read result.
- Pin hashline at the above revision. Use the actual anchored read, including its exposed line and snapshot tag in the same session as edit; do not synthesize identifiers or bypass the seen-line rule. Keep native approvals and LSP configuration comparable or document why they differ.
- Record direct safe stale recovery separately if upstream proves it can apply the intended edit without a reread. A fixture whose policy differs is not a failure that can be ranked. If testing Rust `omp-edit` with an injected host rather than the registered tool, run both engines at equivalent boundaries and label them **engine-only**. Do not compare that timing against the table above.

No Oh My Pi performance or correctness result is claimed.
