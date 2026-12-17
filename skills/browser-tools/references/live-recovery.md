# Live Chrome recovery

When diagnosing the connection or tab ownership, start with `browser` and `tool: "list_pages"`. It checks the connection and shows tab IDs and the bridge's `owned` IDs. For one tool schema, use `{tool: "__list__", args: {name: "tool_name"}}`. Omit `name` only for the full catalog; it lists schemas, not tabs. Use only the task tab; if output is truncated, read the needed lines from the reported spill file rather than guessing an ID.

| Signal | Next step |
| --- | --- |
| `browser` is absent | Ask the user to run `/browser on`. Use the `browser` tool directly when it appears; do not call `tool: "browser"`. |
| `not-armed` | Ask the user to enable remote debugging at `chrome://inspect/#remote-debugging` in Chrome running without debug flags. The extension does not launch Chrome. |
| `allow-pending` or timeout establishing the browser connection | Check whether Chrome is still running and ask the user to confirm or approve the Allow prompt. After confirmation, test once with `list_pages`. If permission is denied or a tool gate blocks the action, stop and follow its remedy; do not switch drivers or profiles to circumvent it. |
| Browser restarted/reconnected, page IDs changed, or MCP server exited | Run `list_pages`, then use a fresh ID only for a tab you can verify is yours. If ownership was lost or the tab is missing, use `navigate_page` with `args: { url }` and no `pageId` to open a new task tab. A new Allow prompt may be required. |
| Bridge request timeout | The request may have run. Inspect the task tab and resulting state before retrying any action, especially a click or submit. Retry at most once with a narrower read or a shorter wait if appropriate. |
| `new-page-unparsed` | Chrome may already have opened a tab that the bridge did not mark as owned. Check `list_pages`; do not guess ownership or pass `takeover`. If still needed, `new_page` with `args: { url }` can open a fresh task tab; continue only if it returns `ownedPage`. Report a recurring parse failure separately. |
| `not-owned` | Open a task tab instead. `args.takeover: true` is only for navigating or closing a specific tab the user asked you to use. |
| `wait_for` timed out but Chrome is responding | Inspect the rendered state before retrying. This is not a connection failure. |
| Stale or unknown element `uid` | Take one fresh `take_snapshot` on the same task tab. Find the intended element by role and name in that snapshot or its spill, then use its new UID. Do not resend the old UID or guess. If it is absent, inspect the current state before retrying; if the failed action may have taken effect, confirm the outcome first. |
| `fill` or `click` times out on a control | First inspect whether the action took effect. If not, take one fresh snapshot and check that the intended control is present, visible, enabled, and editable for `fill`; inspect an overlay or loading state if relevant. Retry only after the evidence identifies a changed target or condition. Do not substitute a synthetic DOM action to bypass an interaction failure. |

Do not relaunch Chrome or resend an action in a loop. If the user's Chrome remains unavailable, report what is blocked; offer the isolated headless recipe only if it answers the task without the user's browser state. `/browser off` is a user command, not `tool: "__quit__"`; it releases the bridge and leaves tabs open.

## Optional fallback profile

Use `scripts/browser-start.js` only on user request. It starts a fresh profile on `localhost:9222`, not the user's running profile. The legacy selector helper `scripts/browser-pick.js` requires `puppeteer-core`; if dependencies are missing, ask before running `npm install` in `<skill-dir>`. Helper endpoint resolution is `BROWSER_CDP_ENDPOINT`, then the `DevToolsActivePort` WebSocket path, then `http://localhost:9222`. Do not use these helpers as an alternate live driver. The isolated headless recipe does not use this profile or need these dependencies.

Cancelling a queued tool call prevents dispatch once the bridge sees the connection close. Cancelling a compact text wait (`__wait__` or waiting `__find__`) releases Pi’s queue without restarting Chrome. Chrome may finish its current short wait before allowing the next inspection. Raw `wait_for` keeps the timeout you supplied; Chrome may hold its queue until that wait finishes. If an action already started, cancellation does not undo it; inspect the tab before retrying.
