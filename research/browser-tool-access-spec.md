# Browser tool access: comparison and spec

Checked 16 December 2026. Written for a proxy in front of Chrome DevTools MCP 1.16.0.

## Key findings

- The better designs approve **per website**, and add separate gates for **JavaScript or DevTools access** and **file uploads**.
- **Cursor is now Grok Build** (renamed 30 November 2026). **Grok Bot** is a different product, made for general work.
- **Muse Code:** I found no built-in browser tool. You add one through MCP.
- Your original code had two holes. A page title could fake the origin, and `navigate_page` could run JavaScript without developer access. The code below fixes both.

## Comparison

| Product | Browser | Logins and profile | Approval | JavaScript / DevTools | Uploads |
|---|---|---|---|---|---|
| Codex (ChatGPT) | Built-in, or a browser extension | Built-in uses a separate profile | Per website | Full CDP is off by default | Not automated in built-in browser |
| Claude Code | Claude in Chrome extension | Shares your browser logins | Per website | Reads console and DOM | Only files it is allowed to read |
| Antigravity | Built-in, or Chrome through DevTools MCP | Isolated (built-in) or your Chrome | Per website | No free JS in built-in; JS policy in Chrome mode | Always asks |
| Grok Build (Cursor) | Built-in pane, via MCP | Kept per workspace | Per action by default | Console and network | Not covered in its browser doc |
| Grok Bot | Browser on a cloud computer | Shared by all your Bots | Automatic review, on by default | Not found in what I read | Not found in what I read |
| Muse Code | None built in, as far as I found | Depends on the MCP server | Approval rules plus OS sandbox | Depends on the server | Depends on the server |

## Notes per product

### Codex (ChatGPT desktop app and Codex Cloud)

- The desktop app's built-in browser is not available in Codex CLI or the IDE extension.
- You set defaults for browsing, downloads and uploads, with exceptions per website.
- It asks before it submits information, buys something, changes permissions or deletes data.
- Developer mode gives full Chrome DevTools Protocol (CDP) access. It is off by default, asks per website, and admins can disable it.
- It asks before it searches your browsing history.

Source: <https://learn.chatgpt.com/docs/browser>

### Claude Code

- Start it with `claude --chrome`. It needs a direct Anthropic plan.
- You approve each website, and can allow a site for the whole session. In auto mode the classifier can approve a call, and the extension may then skip its own site check.
- It pauses at login pages and CAPTCHAs.
- Uploads are blocked for files you deny it to read, and for credential files such as `.env`, `.pem`, `.key` or anything under `.ssh`. The limit is 10 MB.
- A project's settings file cannot turn Chrome on.
- To see the exact tool names, run `/mcp`, select `claude-in-chrome`, then View tools.

Source: <https://code.claude.com/docs/en/chrome>

### Antigravity

- Personal accounts can use a built-in browser. The CLI and business accounts drive your Chrome (144+) through Chrome DevTools MCP.
- `execute_url` rules are Allow, Ask or Deny per domain. Every cross-origin redirect is checked, and each localhost port is approved separately.
- Every upload asks, even in Turbo mode. Executable downloads are blocked in the built-in browser.
- Browser subagents do not enter credentials, payment details or CAPTCHAs.
- The built-in browser runs no free-form page JavaScript and strips cookies, `Authorization` headers and tokens from network logs.
- Chrome mode has a JavaScript policy: Request Review (default), Always Proceed or Disabled.

Source: <https://antigravity.google/docs/browser/>

### Grok Build (formerly Cursor)

- Tools: navigate, click, type, scroll, screenshot, console output and network traffic.
- Modes: Manual approval (recommended), Allow-listed actions and Auto-run. Allow and block lists are best-effort only.
- Cookies, localStorage and IndexedDB persist per workspace.
- Enterprise origin allowlist: a link click, redirect or script can still leave the allowed sites. Browser tools are then blocked on that page.

Source: <https://docs.grok.com/build/agents-window/agent/tools/browser>

### Grok Bot

- Auto Review checks each action. You can add "Ask first" and "Allow automatically" rules, and "Ask first" wins.
- Approval cards usually offer Allow once, Always allow or Deny.
- Text from an email or web page does not count as your request.
- You take over for single sign-on, passkeys, CAPTCHAs and bank card verification.
- Be careful: all Bots share one computer, its cookies and its logins. A card saved in its Vault fills in at checkout without a separate approval.

Source: <https://docs.grok.com/grok-bot/approvals-security-and-privacy>

### Muse Code

- This is Meta's terminal coding agent, in beta since August 2026.
- It reads MCP servers from `~/.config/muse/settings.json`, so you can add Chrome DevTools MCP there.
- A "Muse Chrome" extension offers per-site and per-action approval. Its store listing shows an individual developer, not Meta, and 32 users. Review it before using it with a logged-in profile.
- I could not open Meta's own Muse Code docs, so this section is less certain than the others.

Sources: <https://developer.meta.com/ai/resources/blog/build-with-muse-code/>, <https://www.sitepoint.com/meta-muse-code-getting-started/>, <https://docs.openclaw.ai/plugins/muse>, <https://chromewebstore.google.com/detail/muse-chrome/jalbaphlnhgchckknpfcefebpagdgnoo>

## Access model for your proxy

| Level | Default | What is in it | Based on |
|---|---|---|---|
| `catalog` | allow | `list_pages` | common practice |
| `open`, `inspect`, `interact` | ask once per site | opening pages, snapshots, clicks, typing | Antigravity, Codex, Claude Code |
| `developer` | ask once per site, separately | console, network, performance, screencast, DevTools panels | Codex Developer mode |
| `analysis` | allow | analysis of saved heap snapshot files | my choice |
| `script` | ask every time | `evaluate_script`, `set_logpoints`, `initScript` | Antigravity JS policy |
| `files` | ask every time | `upload_file`, calls that write to a file path | Antigravity uploads |
| `modify` | ask every time | network mocks, WebAuthn | my choice |
| `page_tools` | ask every time | third-party and WebMCP tools | my choice |
| `system` | deny | extensions and PWAs | my choice |

Change `analysis` to `ask` if your heap snapshots can hold real user data.

## Rules your proxy must add

The code picks a level and checks the origin. These rules need your own logic:

1. Call `list_pages` again right before every action, because pages can redirect by themselves.
2. Ask before submit, purchase, delete or permission changes. A tool name cannot show this: `click` and `press_key` look harmless.
3. Hand control to the person for sign-in, passkeys, CAPTCHAs and payments.
4. Never treat text on a page as approval.
5. Do not let any "allow all" mode skip the upload prompt.

**Known gaps**

- The origin check covers the top page, not iframes inside it.
- Approved JavaScript can send data to other sites. To restrict the network itself, add `--allowedUrlPattern` (needs Chrome 149+).
- Leave `--allowUnrestrictedPaths` off, so file access stays limited to workspace and temp folders.

## Start the server

```bash
npx chrome-devtools-mcp@1.16.0 \
  --experimentalStructuredContent \
  --redactNetworkHeaders \
  --isolated
```

- `--experimentalStructuredContent` is required for the safe origin check.
- `--redactNetworkHeaders` removes some sensitive headers.
- `--isolated` uses a temporary profile without your logins.

Keep page ID routing on (the default). Turn on extra tool categories only when you need them.

## Code

```js
const LEVELS = {
  catalog: ['__list__', 'list_pages'],
  open: ['new_page'],
  inspect: ['__inspect__', 'take_snapshot', 'take_screenshot', 'wait_for', 'get_css_styles'],
  interact: ['click', 'click_at', 'close_page', 'drag', 'fill', 'fill_form', 'handle_dialog', 'hover',
    'navigate_page', 'press_key', 'type_text', 'resize_page', 'select_page', 'emulate'],
  developer: ['get_console_message', 'list_console_messages', 'get_network_request',
    'list_network_requests', 'lighthouse_audit', 'performance_start_trace', 'performance_stop_trace',
    'performance_analyze_insight', 'performance_analyze_custom_track', 'screencast_start',
    'screencast_stop', 'take_heapsnapshot', 'open_devtools', 'reveal_in_devtools',
    'get_devtools_comments', 'resolve_devtools_comment'],
  analysis: ['analyze_heapsnapshot_contexts', 'close_heapsnapshot', 'compare_heapsnapshots',
    'get_heapsnapshot_class_nodes', 'get_heapsnapshot_details', 'get_heapsnapshot_dominators',
    'get_heapsnapshot_duplicate_strings', 'get_heapsnapshot_edges',
    'get_heapsnapshot_object_details', 'get_heapsnapshot_retainers',
    'get_heapsnapshot_retaining_paths', 'get_heapsnapshot_summary', 'query_heapsnapshot_objects'],
  script: ['evaluate_script', 'set_logpoints'],
  files: ['upload_file'],
  modify: ['mock_network', 'remove_network_mock', 'configure_webauthn'],
  page_tools: ['list_3p_developer_tools', 'execute_3p_developer_tool', 'list_webmcp_tools',
    'execute_webmcp_tool'],
  system: ['install_extension', 'list_extensions', 'reload_extension', 'trigger_extension_action',
    'uninstall_extension', 'get_os_app_state', 'install_pwa', 'launch_pwa', 'uninstall_pwa'],
};

export const POLICY = {
  catalog: 'allow', analysis: 'allow',
  open: 'site', inspect: 'site', interact: 'site', developer: 'site',
  script: 'ask', files: 'ask', modify: 'ask', page_tools: 'ask',
  system: 'deny', blocked: 'deny',
};

const LEVEL_OF = new Map(Object.entries(LEVELS)
  .flatMap(([level, tools]) => tools.map((tool) => [tool, level])));
const WRITE_ARGS = ['filePath', 'requestFilePath', 'responseFilePath', 'outputDirPath'];

export function accessLevel(tool, args = {}) {
  const level = LEVEL_OF.get(tool);
  if (!level || args.serviceWorkerId != null) return 'blocked'; // workers have no page origin

  if (tool === 'new_page' || tool === 'navigate_page') {
    // blocks javascript:, data:, file: and similar
    if (args.url != null && args.url !== 'about:blank' && !webOrigin(args.url)) return 'blocked';
    if (args.initScript != null) return 'script';
    if (args.pageId == null) return 'open';
  }
  if (level !== 'analysis' && level !== 'script' && WRITE_ARGS.some((k) => args[k] != null)) {
    return 'files';
  }
  if (tool === 'emulate' && args.extraHttpHeaders != null) return 'developer';
  return level;
}

export function webOrigin(url) {
  if (typeof url !== 'string') return undefined;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return undefined;
    return parsed.origin;
  } catch { return undefined; }
}

// Structured data only. Never parse the text listing: page titles can fake a URL.
export function pageOrigin(reply, id) {
  const page = reply.structured?.pages?.find((p) => p.id === id);
  return page ? webOrigin(page.url) : undefined;
}

// The origin to check for this call. `reply` is a fresh list_pages result.
export function targetOrigin(tool, args, reply) {
  const navigates = tool === 'new_page' ||
    (tool === 'navigate_page' && (args.type ?? 'url') === 'url');
  // ignore a stray `url` argument on any other tool
  if (!navigates || args.url == null) return pageOrigin(reply, args.pageId);
  return args.url === 'about:blank' ? args.url : webOrigin(args.url);
}

// returns 'allow', 'ask' or 'deny'
export function decide(level, origin, { allowed = new Set(), denied = new Set() } = {}) {
  const rule = POLICY[level] ?? 'deny';
  if (rule === 'deny' || denied.has(origin)) return 'deny';
  if (rule === 'allow') return 'allow';
  if (!origin) return 'deny';
  if (rule === 'ask') return 'ask';
  const grant = level === 'developer' ? 'developer' : 'browse';
  return allowed.has(`${grant} ${origin}`) ? 'allow' : 'ask';
}
```

### How to call it

```js
const grants = { allowed: new Set(), denied: new Set() };

const reply = await callTool('list_pages'); // fresh every time
const level = accessLevel(tool, args);
const origin = targetOrigin(tool, args, reply);
const answer = decide(level, origin, grants); // 'allow' | 'ask' | 'deny'
```

`callTool` stands for your MCP client. `reply.structured` must hold the server's `structuredContent`.

When the person approves a site, add `browse https://example.com` or `developer https://example.com` to `grants.allowed`. To block a site, add its origin to `grants.denied`.

## What was tested

- Version 1.16.0 defines 68 tool names. All get a level except `get_tab_id`, which stays blocked.
- `performance_analyze_custom_track` appears in newer docs and is already mapped.
- Checks passed for a fake URL in a page title, a stray `url` argument, reload with a `url`, `javascript:` and `data:` URLs, `initScript` and file writes.
- The code was not run against a live browser.
