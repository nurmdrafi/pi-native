# Debugging failing e2e / browser-mode specs live

Read when a Playwright/Vitest-browser spec fails and runner log doesn't explain it — inspect live case instead of guessing from stack traces.

**Go live after ONE unexplained failure** — repeated log re-reads = anti-pattern: live replay routinely settles in minutes what hours of log analysis couldn't, surfacing real library bugs logs never show (crashing documented patterns, event-payload changes).

**Occluded-window freeze — check harness before rerunning.** Chromium freezes rendering (rAF + compositing) for occluded/backgrounded windows. Headed visual/e2e step reports "nothing happened" → suspect this first: verify by bringing window to front or screenshotting before rerunning suite — blind reruns reproduce same freeze.

## Procedure

0. Consume runner artifacts first: failure screenshot/trace/report + saved run logs usually answer with zero execution (see `playwright-tester` "Debugging a FAIL"). User asks for screenshot of failing case → prefer runner's failure screenshot over live one. Go live only when artifacts don't explain.
1. Start dev/test server in background (e.g. `npm run e2e:serve &`).
2. `browser navigate_page { url: <failing case URL> }` — opens a new tab; keep the `pageId` from `ownedPage` in the reply for every later call.
3. `browser take_snapshot { pageId }` as the baseline, then replay spec's steps with `browser` calls — `click`/`fill`/`press_key` on the snapshot's `uid`s, or `evaluate_script` IIFEs to read app state (any exposed global, e.g. `window.__APP__`) — and compare against the spec's assertions.
4. Fix spec or app, re-run runner headless to confirm.
5. Live window showing nothing moving = usually occlusion, not bug: Chromium suspends rAF/compositing for backgrounded/covered windows, map/canvas interactions replay silently. Bring tab to front (or run step headless) before concluding events don't fire — don't rerun suite.

Vitest Browser Mode failing cases replay the same way; open the failing case URL exactly as the spec does.

## Console and network reads

Built in — nothing to inject. Both list everything since the last navigation (uncaught exceptions included):

- `browser list_console_messages { pageId, types, pageSize }` — `types` filters by console type (e.g. `error`), `includeStackTraces` adds stacks, `includePreservedMessages` keeps messages from before the last navigation. `get_console_message { pageId, msgid }` returns one message in full.
- `browser list_network_requests { pageId, resourceTypes, pageSize }` — status per request, `resourceTypes` filters by resource type, `includePreservedRequests` spans navigations. `get_network_request { pageId, reqid }` returns headers (incl. Cookie) and body — large; read-only unless the task needs it.

Replies are capped at 40 lines / 2 KB and the full text is spilled under `$TMPDIR` — `rg` the spilled file instead of re-running with bigger pages.

## Pitfalls seen in practice

- Blank page, no error overlay: a harness that traps page errors in its own recorder (`window.__pageErrors__`) hides them from the console — read that global with `evaluate_script`; otherwise `list_console_messages` already has them.
- Bare-specifier imports don't resolve in page context — `evaluate_script` runs in the page, not a bundler. IIFEs over already-loaded globals, or probe via harness.

## Event-flow tracing (canary probe)

Listener seems registered but never fires → instrument live object's event system, replay — settles "registered vs consumed vs removed" in one round where log-guessing failed repeatedly:

```javascript
// Canary next to the suspect registration
map.once('mouseup', () => console.log('canary-once-fired'))
const origOnce = map.once.bind(map)
map.once = (ev, fn) => { console.log('once-reg:', ev); return origOnce(ev, fn) }
// read the log after replay (list_console_messages): registration without
// firing = remover or event-name mismatch; canary fires but handler doesn't = different instance
```

## Engine source = ground truth

Live behavior contradicts expectation → read installed library's source (its dist in `node_modules`) for binding/gating logic — `rg` dist for `_on`, `once(`, event names. Source explains WHY (binding target, state machine, payload shape); live probe confirms. Two failed synthetic-event strategies + an "event-payload lost a field" mystery both answered by reading dist directly — payload changes across major versions (e.g. drag events losing `lngLat`) visible in shipped code + `.d.ts`.

## Slow startup: measure before modifying

Browser interaction feels slow → attribute delay before changing anything. Time separately: the first `browser` call of a session (bridge start + MCP connect — a pending Allow-dialog shows as `allow-pending`), `list_pages`, then the first action (`evaluate_script` with `1+1`). Classify: connection, navigation, or application readiness (app boot / API deps). Typical signatures: everything fast except `navigate_page` → application/server, not the browser; slow first call but fast later → connection setup.
