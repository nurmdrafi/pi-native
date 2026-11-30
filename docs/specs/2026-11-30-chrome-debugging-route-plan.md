# Canonical Chrome debugging route — implementation plan (Spec A)

Companion to: `docs/specs/2026-11-30-chrome-debugging-route-design.md`.
Self-contained and ordered. Paths are relative to `~/.pi/agent`. Steps marked **needs user** require the user's Chrome and one Allow-click.

## Step 0 — clean base + baseline

```bash
cd ~/.pi/agent
git status --short          # only the two new docs/specs files may be untracked
```

Prefix baseline: start a pi session, send `ping`, and record the first assistant turn's `usage` from the newest file in `sessions/` (verify the field names once; they are reused in Step 13). Expected delta after this plan: about 90–100 tokens, one tool definition.

## Step 1 — bridge: testable core + protocol changes

Split `extensions/chrome-devtools-mcp/mcp-bridge.mjs`:

- `bridge-core.mjs` (new) exports:
  - `createBridge({ sockPath, mcpBin, timeoutMs = 300_000, pendingMs = 60_000 })` → `{ listen, close, owned }`.
  - `callTool(name, args)` → `{ isError, text, images: [{ mimeType, data }], structured }` (today images are dropped).
  - `resolveActivePortFile()` → platform path (macOS `~/Library/Application Support/Google/Chrome/DevToolsActivePort`, Linux `~/.config/google-chrome/DevToolsActivePort`), `CHROME_USER_DATA_DIR` overrides.
  - `startMcpChild()`: `spawn(node, [mcpBin, '--autoConnect', '--channel=stable'])`; `mcpBin` from `MCP_BIN`, default the installed binary.
- `mcp-bridge.mjs` becomes the entry: `createBridge({ sockPath: <dir>/bridge.sock }).listen()`; same log lines.

Protocol on the socket (newline JSON, one request per line, replies in arrival order):

| Request | Behavior |
|---|---|
| `{ tool, args }` | `navigate_page` without `args.pageId` → `new_page` → add the returned id to `owned` → `navigate_page`; reply carries `structured.ownedPage`. `navigate_page`/`close_page` on a `pageId` not in `owned` without `args.takeover === true` → `{ error: "not-owned", remedy: "pass takeover:true only when the user asked for that tab" }`. `takeover` is stripped before forwarding. |
| `list_pages` | Passthrough; reply gains `owned: [ids]`. |
| `{ tool: "__list__" }` | `tools/list` → `{ tools: [...] }`. |
| `{ quit: true }` or `__quit__` | Reply `{ ok: true }`, close, kill the child. |
| timeout | `pendingMs` without a connection → `{ error: "allow-pending" }`; `timeoutMs` per request → `{ error: "timeout" }`. |
| child exit | Pending requests get `{ error: "mcp-server-exited" }`; the next request restarts the child. |

Verify: `node --check extensions/chrome-devtools-mcp/bridge-core.mjs && node --check extensions/chrome-devtools-mcp/mcp-bridge.mjs`.

## Step 2 — stub MCP child + bridge tests

- `tests/fixtures/stub-chrome-devtools-mcp.mjs`: stdio JSON-RPC answering `initialize`, `tools/list` (three fake tools), `tools/call` for `new_page` (incrementing `pageId`), `navigate_page`, `list_pages` (two pages: 1 pre-existing, 2 created via `new_page`), `take_screenshot` (one image content block, base64 1×1 PNG), `take_snapshot` (text of 3 KB, for the cap), `__error__` (`isError: true` with "Expected required field: pageId"), `slow` (sleeps 2 s; used with `timeoutMs: 200`).
- `tests/extensions/browser-bridge.test.mjs`: create a bridge on a temp socket with `mcpBin` = the stub; assert framing, order, `__list__`, image passthrough, error passthrough, ownership (new tab without `pageId`; `not-owned` refusal; `takeover` accepted and stripped; `list_pages.owned`), `timeout`, `allow-pending` (stub variant that never answers `initialize`).

Verify: `node --test tests/extensions/browser-bridge.test.mjs`.

## Step 3 — extension: the `browser` tool, `/browser stop`

- `extensions/chrome-devtools-mcp/pi-tools.json`: `{ "tools": ["browser"] }`.
- `extensions/chrome-devtools-mcp/index.ts` (default export `(pi: ExtensionAPI) => void`):
  - `pi.registerTool({ name: "browser", label: "browser", description, parameters, execute, renderCall })`.
  - `parameters`: `tool` (string, required), `args` (object, optional).
  - `description`: the pinned text from spec 1.1, with `<home>` resolved from `PI_CODING_AGENT_DIR` or `~/.pi/agent`.
  - `execute(args)`: (1) `resolveActivePortFile()` missing → throw a tool error with the not-armed remedy; (2) connect `bridge.sock`; `ENOENT`/`ECONNREFUSED` → `spawn(node, [mcp-bridge.mjs], { detached: true, stdio: [...] })` with stdout `/tmp/mcp-bridge.log`, stderr `/tmp/mcp-bridge.err`, poll the socket ≤10 s; (3) write one line; (4) await one reply; (5) envelope: text head 2 KB / 40 lines, spill `$TMPDIR/browser-<stamp>.txt`; images → `$TMPDIR/browser-<stamp>-<n>.<ext>`; `{ error }` → tool error carrying `error` and `remedy`.
  - `renderCall`: `browser <tool>`.
  - `pi.registerCommand("browser", { stop })`: `stop` sends `{ quit: true }` and prints `browser released`.
  - One `promptGuidelines` line: use `browser` for live Chrome work; research → `web-search`; e2e → `playwright-tester`.
- `tests/extensions/browser-tool.test.mjs`: import `index.ts` (same pattern as `tests/extensions/piwrite-render.test.mjs`), call it with a fake `pi` that captures `registerTool`/`registerCommand`; run the stub bridge from Step 2. Assert: not armed → remedy, nothing spawned; dead socket → spawn and wait; text cap + spill path; image → file exists; `isError` → tool error with the server message; `not-owned` passes through with `remedy`; `/browser stop` kills the bridge.
- `tests/extensions/browser-manifest.test.mjs` or an assertion in the above: `pi-tools.json` lists `browser`.

Verify: `npm run typecheck && node --test tests/extensions/browser-tool.test.mjs`.

## Step 4 — live checklist **needs user**

User: enable remote debugging at `chrome://inspect/#remote-debugging` (Chrome running without debug flags), then approve the one Allow-click when the first call connects.

In a pi session, through the tool only (no shell for browser work):

1. `browser list_pages` → confirm `owned: []`; confirm `~/Library/Application Support/Google/Chrome/DevToolsActivePort` now exists (record the path — it corrects `SETUP.md`).
2. `browser navigate_page { url: http://localhost:<dev-server or example.com> }` → a new tab opens; reply has `ownedPage`.
3. `take_snapshot`, `take_screenshot` → PNG path; view with `read`; `list_console_messages`, `list_network_requests`.
4. Concurrency probe: `node -e` Playwright `chromium.connectOverCDP('http://localhost:<port-from-DevToolsActivePort>', { noDefaults: true })` while the bridge is connected. Record accepted/rejected → decides Step 8 wording.
5. Download probe: click a link that downloads. Record what happens → Spec C input.
6. `/browser stop` → banner gone, the agent tab remains open.
7. Quit Chrome, call again → not-armed remedy, nothing spawned.
8. Optional, with `/subagents on`: a child with `tools: [browser]` reuses the connection (one Allow-click total).

Record results in the CHANGELOG entry draft (Step 12). Fix anything that fails before continuing.

## Step 5 — catalog generation

- `extensions/chrome-devtools-mcp/gen-tool-catalog.mjs`: reuse `probe-mcp.mjs`'s handshake + `tools/list` (no Chrome connection); write `skills/browser-tools/references/tools.md` — one section per tool: name, description (first sentence), params (name, type, required), output kind (text / image / both); mark `evaluate_script` and `get_network_request` "read-only unless the task needs it"; header states the chrome-devtools-mcp version and the regeneration command.

Verify: `node extensions/chrome-devtools-mcp/gen-tool-catalog.mjs && rg -c '^### ' skills/browser-tools/references/tools.md` → 33.

## Step 6 — `browser-tools` skill rewrite

- `skills/browser-tools/SKILL.md` (≤40 lines) with this description:

  > Live Chrome work through the `browser` tool (chrome-devtools-mcp on your running Chrome): verify a UI fix in the running app, inspect DOM, console and network, take screenshots; plus kept scripts for element picking, masked cookies and the fresh-profile fallback. Use when a UI change must be verified live or a page's state must be inspected. NOT web research (→ web-search), NOT reproducible e2e specs (→ playwright-tester).

  Sections: Invocation rules (load before any live-browser interaction; no browser when shell or static inspection answers the question; read `references/tools.md` on first browser need); Tab ownership and control (spec Section 2, five rules); Not armed (remedy; fallback profile only on explicit request; fallback port localhost-only); Kept scripts (`browser-pick.js`, `browser-cookies.js`, `browser-start.js` fresh only; endpoint resolution `BROWSER_CDP_ENDPOINT` → active-port file → `http://localhost:9222`); References list.
- `references/tools.md`: from Step 5. `references/efficiency.md`: replace `browser-eval.js` mentions with `evaluate_script`. `references/debugging.md`: replace the injected collector with `list_console_messages` / `list_network_requests`; keep canary and engine-source sections.
- Scripts: delete `browser-nav.js`, `browser-eval.js`, `browser-screenshot.js`, `browser-profile.js`; in `browser-start.js` remove `--profile` and the profile branch; in `browser-pick.js` and `browser-cookies.js` replace the hardcoded `browserURL` with the endpoint resolution. `package.json` dependencies unchanged.

Verify: `node skills/skill-manager/scripts/validate-skill.mjs skills/browser-tools && rg -n '9222' skills/browser-tools` → only the fallback lines.

## Step 7 — `playwright-tester` edits

- `skills/playwright-tester/SKILL.md`: Modes → "Isolated (default): fresh Chromium, auth via recorded `storageState`; Attach (explicit opt-in): your running Chrome, `workers: 1`" with the Step 4.4 result as the concurrency note (bridge paused for the run, or not); endpoint resolution `E2E_CDP_ENDPOINT` → active-port file → `http://localhost:9222`; Recon tools → `browser` tool (`take_snapshot`, `take_screenshot`) or `npx playwright codegen`; description:

  > Playwright test automation — e2e specs, stress/update-flow runs, bug-hunt iterations, slow-startup diagnosis. Isolated Chromium by default (auth via recorded storageState); attaches to your running Chrome only in explicit attach mode. Use for any Playwright/e2e/browser-automation task, including 'untested critical paths' / 'no e2e coverage' gaps (auth flow, 401 ladder, wallet/settlement). NOT one-off DOM poking (→ browser-tools), component specs (Vitest), CI.
- `assets/e2e/fixtures/cdp.ts`: `CDP_ENDPOINT = process.env.E2E_CDP_ENDPOINT || activePortFile() || "http://localhost:9222"`; the connect error names all three.

Verify: `node skills/skill-manager/scripts/validate-skill.mjs skills/playwright-tester`.

## Step 8 — `puppeteer`: move, then delete

- Create `skills/browser-tools/references/pdf-and-interception.md`: three-line header (library snippets, not a driving route), then the current "Screenshot & PDF", "Print parity (HTML → PDF)", "Network Interception" sections verbatim.
- `git rm -r skills/puppeteer`; if an untracked `node_modules/` remains inside, ask before `rm -rf` (recursive removal rule).

Verify: `rg -n 'puppeteer' skills/ docs/ rules/ AGENTS.md README.md --glob '!docs/releases/**'` → only `pdf-and-interception.md` and `web-search`-unrelated history.

## Step 9 — docs

- `extensions/chrome-devtools-mcp/SETUP.md`: agent-side usage = the `browser` tool and `/browser stop`; `mcp-client.mjs`/`mcp-drive.mjs` = diagnostics; active-port path per platform.
- `docs/skills.md`: rewrite `browser-tools` and `playwright-tester` rows (descriptions above); remove the `puppeteer` row.
- `docs/native-tools.md` table: `browser` | none (new surface) | images written to `$TMPDIR`, viewed with `read`.
- `rules/tool-use.md`: one line — browser work goes through `browser`; shell is not a browser route.
- `extensions/README.md`: row `chrome-devtools-mcp/` | the `browser` proxy tool + bridge over the user's running Chrome | hooks: none.
- `docs/subagent-orchestration.md`: `ui-verifier` tools → `piread`, `browser`.

Verify: `npm run doc:check`.

## Step 10 — full verification

```bash
npm run typecheck && npm run lint:agents && npm run doc:check && npm test
```

All green. Report any pre-existing failure as such, not as caused by this plan.

## Step 11 — success criteria

- `rg -n '9222' skills/ docs/ rules/` → fallback-profile context only.
- `rg -n 'puppeteer' skills/ docs/ rules/` (minus `docs/releases/`) → none beyond the moved reference.
- Prefix: repeat Step 0's measurement; delta ≈ one tool definition.
- Scenario "verify a UI fix in the running app" **needs user**: new tab, snapshot, screenshot viewed, console and network checked, evidence in the reply, zero shell commands for browser work.

## Step 12 — records

- `research/pi-coding-agent-browser-web-features-guide.md`: update §10 statuses for the rows this plan closes (model-facing tools, isolation conflict recorded, dev-server/console partials, puppeteer). Keep the file: §2.6 and §5 are Spec C's inputs and §10 lists what remains open (artifacts, browser subagent role, Modern Web knowledge). Delete it once Spec C is specced, if you prefer.
- `CHANGELOG.md`: one entry under the unreleased version — `browser` tool + bridge changes, skill alignment, puppeteer removal, live-checklist findings (path, concurrency, downloads).

## Step 13 — commit

Commits follow the ship flow on your approval: `feat(browser): native browser tool over the chrome-devtools-mcp bridge`, `refactor(skills): align browser-tools and playwright-tester to the browser tool`, `docs(skills): drop puppeteer, add pdf-and-interception reference`.

## Rollback

Delete `extensions/chrome-devtools-mcp/index.ts` and `pi-tools.json` (the tool disappears), `git checkout` the skills and docs; the bridge without a caller is inert.
