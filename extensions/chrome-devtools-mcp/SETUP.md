# chrome-devtools-mcp — existing-browser attach runbook

Drives the user's real, logged-in Chrome profile. Sanctioned route since
Chrome 136+ blocks `--remote-debugging-port`/`--pipe` on the default
user-data-dir (verified: developer.chrome.com/blog/remote-debugging-port).

## Installed versions (2026-11-13)

- Chrome 152.0.7977.82 stable, `/opt/google/chrome/chrome`, default profile
  `~/.config/google-chrome` (profiles: `Profile 2/3/4`, no `Default`).
- chrome-devtools-mcp 1.13.0 (npm, this dir; node v24.21.0 pinned in `.nvmrc`).
- Entry: `node_modules/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js`

## One-time setup (user side)

1. Enable remote debugging at `chrome://inspect/#remote-debugging`. Chrome must
   run with NO debug flags — a stale ignored `--remote-debugging-port` hangs the
   internal server at "starting…"; a clean relaunch fixes it at once.
2. Chrome then writes `DevToolsActivePort` into its user-data-dir on start
   (line 1: the port; line 2: the browser WebSocket path):
   - macOS: `~/Library/Application Support/Google/Chrome/DevToolsActivePort`
   - Linux: `~/.config/google-chrome/DevToolsActivePort`
   - Windows: `%LOCALAPPDATA%\Google\Chrome\User Data\DevToolsActivePort`
   - `CHROME_USER_DATA_DIR` overrides the directory (`resolveActivePortFile()`).
3. Approve the Allow-dialog Chrome shows when the first MCP client connects —
   once per bridge lifetime, not per call.

## Agent-side usage

The `browser` tool is the only route (`index.ts`), registered **inactive** in
top-level sessions (zero prompt tokens): `/browser on` enables it (or
`BROWSER_TOOL=1` at process start); subagent sessions get it active.
`browser { tool, args }` → `bridge.sock` → `mcp-bridge.mjs` → chrome-devtools-mcp → Chrome. A dead socket
spawns the bridge detached and waits up to 10 s. Startup errors point to a
private `pi-browser-*/bridge.log` in the system temp directory. If the bridge
was killed during startup, check no process is starting before removing the
empty `bridge.sock.startup` lock directory beside the socket.
A missing `DevToolsActivePort` file fails with the not-armed
remedy and starts nothing. Replies are capped at 40 lines / 2 KB, the full text
spilled under `$TMPDIR`, images written as files.

- Catalog: `skills/browser-tools/references/tools.md` (regenerate with
  `node gen-tool-catalog.mjs`); `browser { tool: "__list__" }` is the raw list.
- For a text-first check, `browser { tool: "__inspect__", args: { pageId } }`
  returns compact state from a task-owned tab without a screenshot or DOM dump.
  See [efficient inspection](../../skills/browser-tools/references/efficiency.md).
- Tab ownership: `navigate_page` without `pageId` opens a new tab (`ownedPage`);
  `navigate_page`/`close_page` on other tabs need `takeover: true` and the
  user's request. `/browser off` drops the bridge (banner goes; tabs stay) and
  hides the tool again.

## Diagnostics (manual, shell only)

```bash
node probe-mcp.mjs                      # handshake + tools/list, no Chrome
node live-test.mjs                      # list_pages end-to-end
node mcp-client.mjs 'list_pages:{}'     # one call against a running bridge
node mcp-client.mjs '__quit__'          # stop: drops banner
node mcp-drive.mjs 'list_pages:{}'      # one-shot, no bridge (dialog per run)
```

## Gotchas found

- Auto-connect is passive: the server only reads `DevToolsActivePort`; it
  cannot force the enable. Missing file = Chrome side not armed or stale flag.
- `--channel=stable` must match the installed Chrome channel.
- Root-cause chain if attach fails, in order: Chrome running? file exists?
  debug flags absent from process? channel correct?
- The chrome://inspect route serves only the WebSocket path from the active-port
  file: `/json/version` and `/json/list` return 404 (2026-11-30). `curl` of
  `/json/version` is not a readiness check here, and an `http://` endpoint never
  connects — build `ws://localhost:<port><path>` from the file instead.
- Chrome accepted a second CDP client (puppeteer-core over that WebSocket,
  ~2 s) while the bridge held its connection (2026-11-30). Pausing the bridge
  before an attach-mode Playwright run is policy, not necessity.
- If Chrome restarts (DevToolsActivePort changes): the MCP child exits, pending
  calls get `mcp-server-exited`, the next call restarts it (new Allow-click).

## Fallback

Dedicated debug profile (works, zero dialogs, separate login):
`google-chrome --user-data-dir=~/.config/chrome-cdp --remote-debugging-port=9222`
— dir kept at `~/.config/chrome-cdp` from the pre-MCP attempt. Only on explicit
request; `skills/browser-tools/scripts/browser-start.js` launches a fresh one.
