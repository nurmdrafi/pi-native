# chrome-devtools-mcp tool catalog (chrome-devtools-mcp 1.13.0)

Generated from `tools/list` by `node extensions/chrome-devtools-mcp/gen-tool-catalog.mjs`; regenerate after an upgrade, do not edit by hand.

Call through the `browser` tool with a tool name and its arguments. Use `pageId` for tab actions. The agent can see tabs opened in its session or granted by the operator with `/browser grant ID`. New origins, interactions, and elevated DevTools calls may require approval. The inline result is capped at 40 lines / 2 KB. The wrapper redacts URLs in text results and their spills. Use the local operator commands for file exports. See the browser setup guide for permissions and workflows.

## Navigation

### close_page
Closes the page by its index.
Params: `pageId` number (required). Output: text.

### list_pages
Get a list of pages open in the browser.
Params: none. Output: text. Read-only.

### navigate_page
Go to a URL, or back, forward, or reload.
Params: `pageId` number (required), `type` url|back|forward|reload, `url` string, `ignoreCache` boolean, `handleBeforeUnload` accept|dismiss, `initScript` string, `timeout` integer. Output: text.

### new_page
Open a new tab and load a URL.
Params: `url` string (required), `background` boolean, `isolatedContext` string, `timeout` integer. Output: text.

### select_page
Select a page as a context for future tool calls.
Params: `pageId` number (required), `bringToFront` boolean. Output: text. Read-only.

### wait_for
Wait for the specified text to appear on the selected page.
Params: `pageId` number (required), `text` string[] (required), `timeout` integer, `visible` boolean. Output: text. Read-only.

## Debugging

### evaluate_script
Evaluate JavaScript inside the target page.
Params: `pageId` number (required), `function` string, `sourcePath` string, `format` function|script, `args` string[], `dialogAction` string, `waitForStableDom` boolean. Output: text. Use read-only unless the task needs it.

### get_console_message
Gets a console message by its ID.
Params: `pageId` number (required), `msgid` number (required). Output: text. Read-only.

### get_css_styles
Retrieve matched CSS rules, inline styles (element.style), inherited styles, custom properties, and cascade wrappers (@layer, @media, @container, @scope) for an element identified by its UID.
Params: `pageId` number (required), `uid` string (required), `pageSize` integer, `pageIdx` integer. Output: text. Read-only.

### lighthouse_audit
Get Lighthouse scores, failing audits, and the DOM nodes they flag for accessibility, SEO, best practices, and agentic browsing.
Params: `pageId` number (required), `mode` navigation|snapshot, `device` desktop|mobile, `outputDirPath` string. Output: text.

### list_console_messages
List all console messages for the target page since the last navigation.
Params: `pageId` number (required), `pageSize` integer, `pageIdx` integer, `types` string[], `includePreservedMessages` boolean, `includeStackTraces` boolean, `serviceWorkerId` string. Output: text. Read-only.

### screencast_start
Starts recording a screencast (video) of the target page.
Params: `pageId` number (required), `filePath` string. Output: text.

### screencast_stop
Stops the active screencast recording on the target page.
Params: `pageId` number (required). Output: text.

### set_logpoints
Set the complete set of logpoints of the selected page: logpoints not in the list are removed, new ones are added, and an empty list removes all.
Params: `pageId` number (required), `logpoints` string[] (required). Output: text.

### take_screenshot
Take a screenshot of the page or element.
Params: `pageId` number (required), `format` png|jpeg|webp, `quality` number, `uid` string, `fullPage` boolean, `filePath` string. Output: both (text + image; the `browser` tool writes the image under $TMPDIR, inspect the inline image or use an explicitly enabled image viewer).

### take_snapshot
Take a text snapshot of the target page based on the a11y tree.
Params: `pageId` number (required), `verbose` boolean. Output: text.

## Input

### click
Clicks on the provided element.
Params: `pageId` number (required), `uid` string (required), `dblClick` boolean, `includeSnapshot` boolean. Output: text. Pi also accepts optional `expectText`, `expectNewText`, and `waitMs` for a same-origin visible-text confirmation after a single click.

### drag
Drag an element onto another element.
Params: `pageId` number (required), `from_uid` string (required), `to_uid` string (required), `includeSnapshot` boolean. Output: text.

### fill
Type text into an input, text area or select an option from a <select> element.
Params: `pageId` number (required), `uid` string (required), `value` string (required), `includeSnapshot` boolean. Output: text.

### fill_form
Fill out multiple form elements (inputs, selects, checkboxes, radios) at once.
Params: `pageId` number (required), `elements` object[] (required), `includeSnapshot` boolean. Output: text.

### handle_dialog
If a browser dialog was opened, use this command to handle it.
Params: `pageId` number (required), `action` accept|dismiss (required), `promptText` string. Output: text.

### hover
Hover over the provided element.
Params: `pageId` number (required), `uid` string (required), `includeSnapshot` boolean. Output: text.

### press_key
Press a key or key combination.
Params: `pageId` number (required), `key` string (required), `includeSnapshot` boolean. Output: text.

### type_text
Type text using keyboard into a previously focused input.
Params: `pageId` number (required), `text` string (required), `submitKey` string. Output: text.

### upload_file
Upload a file through a provided element.
Params: `pageId` number (required), `uid` string (required), `filePaths` string[] (required), `includeSnapshot` boolean. Output: text.

## Network

### get_network_request
Gets a network request by an optional reqid, if omitted returns the currently selected request in the DevTools Network panel.
Params: `pageId` number (required), `reqid` number, `requestFilePath` string, `responseFilePath` string. Output: text. Use read-only unless the task needs it.

### list_network_requests
Lists the most recent requests for the target page since the last navigation.
Params: `pageId` number (required), `pageSize` integer, `pageIdx` integer, `resourceTypes` string[], `includePreservedRequests` boolean. Output: text. Read-only.

## Performance

### performance_analyze_insight
Provides more detailed information on a specific Performance Insight of an insight set that was highlighted in the results of a trace recording.
Params: `pageId` number (required), `insightSetId` string (required), `insightName` string (required). Output: text. Read-only.

### performance_start_trace
Start a performance trace on the target webpage.
Params: `pageId` number (required), `reload` boolean, `autoStop` boolean, `ignoreCache` boolean, `filePath` string. Output: text.

### performance_stop_trace
Stop the active performance trace recording on the target webpage.
Params: `pageId` number (required), `filePath` string. Output: text.

## Emulation

### emulate
Emulates various features on the target page.
Params: `pageId` number (required), `networkConditions` Offline|Slow 3G|Fast 3G|Slow 4G|Fast 4G, `cpuThrottlingRate` number, `geolocation` string, `userAgent` string, `colorScheme` dark|light|auto, `forcedColors` active|none|auto, `prefersContrast` more|less|custom|no-preference|auto, `prefersReducedMotion` reduce|no-preference|auto, `viewport` string, `extraHttpHeaders` string. Output: text.

### resize_page
Resizes the page's window so that the page has specified dimension.
Params: `pageId` number (required), `width` integer (required), `height` integer (required). Output: text.

## Memory

### take_heapsnapshot
Capture a heap snapshot of the target page.
Params: `pageId` number (required), `filePath` string (required). Output: text.
