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
  `node gen-tool-catalog.mjs`); `browser { tool: "__list__" }` is the raw list. Add `args: { name: "navigate_page" }` to return just one exact schema.
- Given an accessible label, `browser { tool: "__find__", args: { pageId, text: "Save changes" } }`
  returns up to eight matching rows from a fresh snapshot of an owned or granted
  tab. Use `role` and `exact: true` to narrow matching, or `waitMs` (up to 5000) to wait once for visible text. Snapshot matching is case-insensitive; the optional text wait is case-sensitive.
- For a text-first check, `browser { tool: "__inspect__", args: { pageId } }`
  returns compact state from a task-owned tab without a screenshot or DOM dump.
  Set `args.waitForReadyMs` (0–5000) to wait for document readiness in the
  same call instead of polling. It doesn't check app hydration.
  See [efficient inspection](../../skills/browser-tools/references/efficiency.md).
- When Pi navigates to a loopback URL without a tab ID, it first checks for an
  existing tab on the same origin and path. Reuse keeps the current document
  and filters. A tab this session cannot yet access is shown in a private
  picker; selecting it grants access. If the requested URL specifies a query
  or fragment, those must match too. Use explicit `new_page` for a fresh tab.
- Pi session access: a model can inspect a task tab it opened or a tab granted
  by the operator with `/browser grant ID`. Model-facing navigation replies omit
  Chrome's whole-window tab lists; the operator still has `/browser pages`.
  Grants are scoped to the tab's
  current origin and expire when the session or bridge resets. Approve each
  origin (scheme, host, and port) once for routine actions on task tabs.
  Granting an existing tab includes routine access to that origin. Raw script
  evaluation, elevated DevTools calls, dialog responses, tab closure, and
  history navigation still ask separately. Explicit navigation to a different
  origin needs its own site approval. Use `/browser pause` for manual sign-in;
  pause clears site approvals, and `/browser resume` lets you approve again.
  The pause stops new calls. Let any in-flight action settle before taking over.
  `/browser off` releases the bridge, keeps Chrome tabs open, and hides the tool.

## Local browser workflows

These operator commands stay outside model context until you submit a draft or
explicitly attach a capture. Use `/browser pages` to select a tab. Enter
opens its action menu; Escape cancels. Selecting a tab does not grant it
or send anything to the model. Granting still asks for confirmation, and
saving a screenshot through the picker is local only.

Reports and artifact paths open in a read-only viewer. Use arrow keys,
Page Up/Down or the mouse wheel to scroll, **C** to copy, and Escape or
Enter to close. In annotation review, Enter explicitly puts the draft in
the composer without sending it; Escape leaves the composer unchanged.

| Command | Behavior |
| --- | --- |
| `/browser pick ID` | Click an element or drag a region in Chrome within 30 seconds. Escape cancels the picker. |
| `/browser note ID [text \| crop]` | Prepare a comment for the picked target, manually selected page text, or the selected region with a local screenshot crop. If the target moves, pick again. Review the draft in Pi before submitting. |
| `/browser style ID PROPERTY VALUE` / `/browser undo-style ID` | Preview or revert inline changes to the picked element on a loopback page. Use `note` to send the resulting style and intended change into Pi. |
| `/browser record ID` / `/browser record ID stop` | Record up to 30 clicks in one local document, then provide the expected visible text. Save a bounded `story.json` and a Playwright spec draft. Typed values and credentials are outside the recording. |
| `/browser verify URL` | Check an already running loopback app in isolated desktop and mobile Chromium. Set optional expected text and replay a saved story. Report HTTP status, overflow, console errors, and failed requests. |
| `/browser evidence URL` | Run the same checks and save local captures, a contact sheet, and reports. Supply an earlier evidence directory for changed crops, or choose video to record the replay. |

`verify` and `evidence` use the app project's installed Playwright with
`routeWebSocket` support (1.48+) and its Chromium runtime. Start the app first
and use a direct loopback route. The runner uses fresh contexts, blocks
cross-origin resources and redirects, and keeps screenshots and video in a
private temporary directory. The report describes the exercised states and
viewports. Use the repository's Playwright suites for broader coverage.

## Updating Chrome DevTools MCP

The npm dependency lives below this extension's `node_modules/`. An upstream
Chrome or MCP dependency update leaves the checked-in Pi wrapper, bridge, and
workflow code in this directory in place. Regenerating the tool catalog updates
`skills/browser-tools/references/tools.md`. After changing MCP versions, verify
tab listing, navigation, evaluation, screenshots, and permission checks before
relying on the new version. Updates to the Pi-native repository itself can
change these source files.

## Diagnostics (manual, shell only)

For a real browser integration test without access to a personal browser,
see the [isolated bridge smoke test and comparison protocol](../../docs/specs/browser-workflow-comparison.md).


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
- `chrome-profile-access-denied` means the process running Pi was denied
  access when reading the debugging file, even if it exists. Toggling remote
  debugging or retrying the same call does not grant filesystem access. Leave
  Chrome permissions unchanged. For local UI testing, use `/browser evidence`
  with the isolated runner instead of attaching to your personal profile.
- **macOS and the VS Code integrated terminal:** If you intentionally attach
  Pi to your personal Chrome profile from VS Code and see
  `EPERM` on `DevToolsActivePort`, you may need to allow **Visual Studio Code**
  under **System Settings → Privacy & Security → Full Disk Access**, then
  quit and reopen VS Code before retrying `/browser pages`. Use narrower
  access when macOS offers it. This is a broad OS permission, not a general
  pi-native requirement; it is not needed for isolated evidence checks and
  does not replace Chrome’s Allow prompt or Pi’s own tab permissions.
  See [Apple’s Full Disk Access guidance](https://support.apple.com/en-us/149699).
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

## Visual regression checks

Use an approved reference for each viewport and state. For two existing local
PNG files, the comparison is offline: it doesn't launch Chrome, use a model, or
write files.

```sh
node scripts/pi-browser.mjs compare expected.png current.png
node scripts/pi-browser.mjs evidence http://localhost:3000/settings --baseline ./reference
```

The second command uses the existing isolated localhost runner and expects
`desktop.png` (1440×900) and `mobile.png` (390×844) in the reference directory.
Use the same browser version, OS, fonts, viewport, device scale (1), theme, and
fixture data for the reference and current rendering. Capture waits for fonts
and disables animations. A difference or size mismatch fails the check (exit
1), but evidence mode still saves screenshots and the report. When pixels
differ, the report links to a cropped region. Invalid input exits 2.

The default is an exact comparison of decoded sRGB pixels. Use
`--pixel-delta N` only when you intentionally allow a channel difference
(for example, known rasterization noise). It does not allow dimension changes.
No reference is updated automatically. A match verifies the captured view
against its reference, not the design quality or every interaction.
