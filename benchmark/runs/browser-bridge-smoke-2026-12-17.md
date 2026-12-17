# Chrome bridge smoke test · 2026-12-17

Office Mac, Google Chrome 159.0.8154.107, Chrome DevTools MCP 1.13.0, Node 24.23.0. The test used an empty temporary profile with a synthetic loopback fixture. It did not touch the regular Chrome profile or call a model.

```sh
node benchmark/browser-bridge-smoke.mjs '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
```

| Case | Result |
| --- | --- |
| Two matching tabs with different filters | The picker offered both. The chosen tab kept its in-memory state. |
| Stale reference after replacing a button in the DOM | Chrome reported that the old element did not become interactive. Pi advised checking the outcome and finding the target again. The new reference clicked successfully. |
| Overlay over an enabled button | One bounded probe returned `blocked` and `enabled: true` (the probe result is a positional array). |
| Read one named form | The compact region returned its textbox and button in 146 bytes, without a sibling control or the textbox value. |
| Wait for a visible completion message | The same success condition returned 628 bytes with the full snapshot, or 19 bytes with the compact wait. A hidden message did not satisfy the visible wait. |
| Cancel a five-second text wait | After cancellation, another tab was inspectable in 357 ms without a bridge restart or another permission prompt. The fixture first gives the original wait 500 ms to start. |
| Find a control inside a named container | Two forms shared a button label. The named scope clicked only the selected form. An unnamed ambiguous scope was rejected, and lookup also found the button in a nested native dialog. |
| Click and confirm in one call | Real Chrome confirmed a successful update. A missing confirmation left the fixture counter at exactly one click. A redirect to another loopback origin stopped verification and a separate inspection was denied. |
| Require newly visible click confirmation | Existing text skipped the click. A hidden message became visible after a delayed update. When no message appeared, the counter confirmed one dispatch and no retry. |
| Find the fixture's failing fetch | The raw list returned 1,267 model-facing UTF-8 bytes. The filtered summary found the HTTP 503 with its request ID in 73 bytes, without the query. |
| Compact inspection, screenshot and cleanup | The page was ready, the screenshot was a local PNG, and both test tabs closed. |

Both network views used one tool call each. The byte comparison is between a complete request list and a focused answer on this fixture, not between identical outputs or a measurement of billed tokens. The scripted UI asserted the expected approval calls; it did not test the system Chrome permission dialog.
