---
name: playwright-tester
description: "Playwright test automation — e2e specs, stress/update-flow runs, bug-hunt iterations, slow-startup diagnosis. Isolated Chromium by default (auth via recorded storageState); attaches to your running Chrome only in explicit attach mode. Use for any Playwright/e2e/browser-automation task, including 'untested critical paths' / 'no e2e coverage' gaps (auth flow, 401 ladder, wallet/settlement). NOT one-off DOM poking (→ browser-tools), component specs (Vitest), CI."
disable-model-invocation: true
---

`<skill-dir>` = this skill's directory (`location` attribute on the injected skill tag; normally `~/.pi/agent/skills/playwright-tester`). All `scripts/`, `references/`, `assets/` paths in this skill resolve under it — never the session cwd.

# Playwright Tester (isolated by default, attach on request)

## Invocation rules

- Load this skill before writing/changing any Playwright test or config code.
- No browser at all when shell, static-code, or unit tests answer the question.
- One-off live inspection/screenshots/DOM poking → the `browser` tool (`browser-tools`). Reproducible automated tests → here. Complements, never duplicates.

## Modes — pick before scaffolding

The example uses Playwright's isolated `page` fixture. Set `E2E_STORAGE_STATE` to the recorded auth-state file if needed. Use `getAppPage()` from `fixtures/cdp.ts` only in a spec explicitly configured to attach.

- Isolated (default): fresh Chromium, auth via recorded `storageState` — record once (`context.storageState({ path: 'e2e/.auth/state.json' })`), then `use: { storageState: … }`. Parallel workers fine — `workers: 1` is the attach-mode constraint only. `webServer` serves production build, `reuseExistingServer: !process.env.CI`. Stress runs and update-flow crosschecks stay here: the daily profile is never touched.
- Attach (explicit opt-in, only when the user asks to use their running Chrome): the developer's Chrome on its remote-debugging endpoint, real logged-in session, `workers: 1`, live debugging. Endpoint resolution: `E2E_CDP_ENDPOINT` → Chrome's `DevToolsActivePort` file (the chrome://inspect route serves only its WebSocket path, no `/json/version`) → `http://localhost:9222`. Concurrency: Chrome accepted a second CDP client while the `browser` bridge was connected (puppeteer-core over that WebSocket, 2026-11-30), but run `/browser off` before an attach run so agent and tests never drive the same tabs. The attach fixture opens its own tab; guard it with `process.env.CI` so one config serves both.
- Component-test boundary: component-level behavior vs repo source (rendering, props, events) → Vitest browser mode; whole-app/user flows + anything vs built artifact → here.

## Pre-flight (mandatory, ~30 s)

0. Detect, never assume URL: before writing target URL, find the running server (recon, not memory).
1. `npx --no playwright --version` resolves the project CLI. Confirm the Playwright-managed Chromium is available; if missing, ask before running `npx playwright install chromium`. The bundled config does not require branded Chrome.
2. Env/credentials present; commit `.env.example`, gitignore `.env` precisely — broad `.env*` once swallowed the example file.
3. Ports — one server owner: the bundled template expects a running app; if the repo configures `webServer`, let Playwright own startup. Check the port and app identity before reusing a listener. Stop only a server this run owns; for an unknown listener, ask or pick a free port.
4. Recon first, full suite second: run single failing spec before any full-suite run; long suites via `nohup … > /tmp/e2e.log 2>&1 &` + poll — full suite can outlive a tool call, get aborted mid-run.
5. "Nothing happened" = diagnose the window, not the app — blind reruns of headed suite = failure mode: Chromium freezes rendering (rAF + compositing) for occluded/backgrounded windows, map/canvas/animation steps silently no-op in headed browser that isn't visible. Before rerunning anything: screenshot or re-run the one step headless — headless works → app fine, window was occluded. One harness check beats N blind reruns.

## Browser coverage

Keep the quick loop on isolated Chromium. If support or fallback differs by engine, use the repo's existing [Playwright projects](https://playwright.dev/docs/test-projects), or add targeted Firefox/WebKit projects using the Playwright device presets. Run the affected spec in each relevant engine (including the fallback branch where applicable). Report engines actually run: device emulation is not a real device, and Playwright WebKit is not shipping Safari.

## Performance rules

- Built-in fixtures (`test('…', async ({ page }) => …)`) — `browser` worker-scoped shared; `page` per-test isolated. Never `chromium.launch()` inside a test.
- Expensive shared setup → worker-scoped custom fixture, not per-test setup.
- Browser install = environment setup, never part of test command.
- `reuseExistingServer: !process.env.CI`; see Pre-flight §3 on mixing servers.
- CI prefers production build; library repos run e2e vs `dist/`.
- Always `headless: true` — headed only when user explicitly asks. No announcement; user knows.
- Never `slowMo` as perf fix; no per-test launches to "isolate" flake.
- Chromium flags: none by default — add one only when required, documented, reason recorded in config, measurably better. (Legit exception: headless GPU/WebGL needs `--use-angle=swiftshader --enable-unsafe-swiftshader`, + `--disable-dev-shm-usage` in containers; `--no-sandbox` only Docker/CI.)
- Tracing/screenshots/video: `on-first-retry` / `retain-on-failure` only.
- Report before/after timings with every performance change.

## Locator strategy

Selectors describe what user sees, priority:
1. `page.getByRole()` with accessible name
2. `page.getByLabel()` for form controls
3. `page.getByText()` for visible content
4. `page.getByTestId()` when app provides test contract
5. CSS/structured last — derived from rendered DOM (recon), never source guesses

Waits: actions auto-wait for actionability; web-first assertions (`await expect(locator).toBeVisible()`) or `locator.waitFor()` — never `waitForSelector`, fixed sleeps, or `networkidle` (SPAs with polling never go idle; poll app-readiness predicates instead).

```js
await page.getByLabel('Email').fill(process.env.E2E_EMAIL);
await page.getByRole('button', { name: 'Sign in' }).click();
await page.waitForURL('**/dashboard');
await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
```

Never claim success without asserting resulting page state — report actions, failures, artifact paths from what page actually shows.

## Reconnaissance-then-action

Before writing selectors on dynamic app: wait for load, inspect rendered DOM (`page.content()`, `locator("button").all()`), screenshot. Selectors from rendered state, never source guesses.

- Never assert an attribute component doesn't forward (`data-testid`, classes) — verify forwarding in live DOM first.
- If a locator matches several elements, scope it to the intended region and verify the expected count. Do not relax a uniqueness check to work around duplicate controls; investigate duplicates that persist after rendering settles.
- Visual identity in CSS (icons as `background-image`, glyphs): assert computed style, not child elements — host app must import every published stylesheet/entry point (a logo once "vanished" because test host never imported library's styles export).
- Cap everything a recon/probe step returns before it lands in context: `JSON.stringify(x).slice(0, 500)` for `page.evaluate` dumps, `t=$(mktemp); <cmd> > "$t" 2>&1 || tail -20 "$t"` (tail only on failure — bare `| tail` masks exit code) on test-run output, `-o`/`| cut -c1-200` when grepping a library's `dist` — minified lines are megabytes; `head -N` bounds lines, not bytes.

Recon tools: the `browser` tool (`take_snapshot`, `take_screenshot` on the running case — same-origin state, no login automation) or `npx playwright codegen <url>` — generating specs without either = failure mode this section prevents.

## Trusted input

Native canvas/gesture components (maps, drawings, editors) bind real container-level `mousedown`, ignore synthetic `dispatchEvent`. Drive with real `page.mouse.down()/move()/up()`. Before ANY synthetic-input attempt: `rg` the library's dist in `node_modules` for event binding — it states the binding target outright; two rounds of failed synthetic probing once answered by one `rg` of source.

## Scaffold

Copy the bundled [config](assets/playwright.config.ts), [CDP fixture](assets/e2e/fixtures/cdp.ts), [API fixture](assets/e2e/fixtures/api.ts), [report fixture](assets/e2e/fixtures/report.ts), and [example spec](assets/e2e/example.spec.ts), keeping their relative layout. E2e code lives in the target repo — inside its existing e2e directory when one exists (`e2e/`, `__tests__/e2e/`, `tests/e2e/`), else `e2e/` when scaffolding fresh. Chrome 155+: `connectOverCDP` must pass `{ noDefaults: true }` (default connect issues browser-level `Browser.setDownloadBehavior`, which Chrome 155+ rejects); the copied `cdp` fixture already does. Add `"e2e": "playwright test"` to package.json. Env: `E2E_APP_URL`, `E2E_CDP_ENDPOINT` (attach mode only), `E2E_AUTH_TOKEN_KEY`, `E2E_EMAIL`, `E2E_PASSWORD`, `E2E_ITERATIONS` — credentials never hardcoded. Adapt only `ADAPT` markers: selectors, endpoints, token key, server-managed fields.

## References

- [references/acceptance-and-budgets.md](references/acceptance-and-budgets.md) — acceptance + artifacts rules, timeout budgeting, slow-startup measurement.
- [references/headed-review.md](references/headed-review.md) — headed review runs (window sizing, per-test hold, camera, occlusion) + headless quirks.
- [references/library-and-stress.md](references/library-and-stress.md) — library/SDK e2e (case registry), update-flow stress pattern, debugging a FAIL.
