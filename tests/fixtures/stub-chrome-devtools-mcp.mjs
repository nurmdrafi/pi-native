// Stub chrome-devtools-mcp for the browser bridge tests: a stdio JSON-RPC
// server with the same handshake and a handful of scripted tools. Ignores
// the CLI flags the bridge passes. Behaviour switches come from STUB_* env:
//   STUB_NO_INIT=1      never answers `initialize` (allow-pending path)
//   STUB_STRUCTURED=1   new_page returns structuredContent.pageId as well
import readline from 'node:readline';
import { runInNewContext } from 'node:vm';

let initialized = false;
let clickCount = 0, waitCount = 0, clickedOrigin, snapshotCount = 0, afterFindMode;
let nextId = 2; // page 1 "pre-exists" (the user's own tab)
const tools = [
  { name: 'list_pages', description: 'Lists pages', inputSchema: { type: 'object' } },
  { name: 'new_page', description: 'Opens a page', inputSchema: { type: 'object' } },
  { name: 'navigate_page', description: 'Navigates', inputSchema: { type: 'object', required: ['pageId'] } },
];

// 1x1 transparent PNG.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const text = (t) => ({ content: [{ type: 'text', text: t }] });

// Chrome's navigation formatter can carry a whole-window inventory alongside
// the operation's own status. Use synthetic tabs so no personal profile opens.
const withPageInventory = (message, id) => {
  const pages = Array.from({ length: 12 }, (_, i) => ({
    id: i + 20, url: `https://unrelated-${i}.example.test/work`,
  }));
  if (id) pages.push({ id, url: 'https://agent.test/', selected: true });
  return {
    ...text([message, '## Diagnostic', 'Check active state.', '## Pages', ...pages.map((page) =>
      `${page.id}: ${page.url}${page.selected ? ' [selected]' : ''}`),
      '## A heading inside a multiline title', 'unrelated-title-continuation',
      '## Extension Service Workers', '99: chrome-extension://unrelated-extension/background.js'].filter(Boolean).join('\n')),
    structuredContent: { message, pages, extensionServiceWorkers: ['unrelated-extension'], reconnected: true },
  };
};

async function call(name, args) {
  switch (name) {
    case 'new_page': {
      if (process.env.STUB_LIVE_SHAPE && !args.url) return { isError: true, ...text('Required: url') };
      const pageId = nextId++;
      if (process.env.STUB_PAGE_INVENTORY) return withPageInventory("Created task tab.", pageId);
      const message = process.env.STUB_LIVE_SHAPE
        ? `## Pages\n1: Existing (https://example.test/123)\n${pageId}: New (${args.url}) [selected]`
        : `Created new page with id ${pageId}`;
      return { ...text(message), ...(process.env.STUB_STRUCTURED ? { structuredContent: { pageId } } : {}) };
    }
    case 'navigate_page':
      if (process.env.STUB_PAGE_INVENTORY) {
        return withPageInventory(args.type === 'reload'
          ? 'Unable to reload the selected page: fixture timeout.'
          : 'Successfully navigated to https://agent.test/.', args.pageId);
      }
      if (args.pageId == null) return { isError: true, content: [{ type: 'text', text: 'Invalid arguments: expected pageId' }] };
      return text(`Navigated page ${args.pageId} to ${args.url ?? '(none)'} args=${JSON.stringify(args)}`);
    case 'fill':
    case 'click':
      if (process.env.STUB_CLICK_CHECK && name === 'click') {
        clickCount++;
        if (args.uid === '99_4') clickedOrigin = 'https://other.example';
        if (process.env.STUB_AFTER_FIND) {
          afterFindMode = args.uid;
          if (args.uid === '99_7') {
            process.stderr.write('fixture click dispatched\n');
            await new Promise(resolve => setTimeout(resolve, 150));
          }
        }
      }
      if (args.uid === '99_1') return { isError: true, ...text('Element with uid 99_1 no longer exists on the page.') };
      if (args.uid === '99_2') return { isError: true, ...text('Timed out after attempting the action.') };
      if (args.uid === '99_3') return { isError: true, ...text('Failed to interact with the element with uid 99_3. The element did not become interactive within the configured timeout.') };
      return text(`${name === 'fill' ? 'Filled' : 'Clicked'} page ${args.pageId}`);
    case 'list_network_requests': {
      if (args.pageId !== 2 || args.pageSize !== 40 || args.resourceTypes?.join(',') !== 'fetch,xhr') {
        return { isError: true, ...text('Unexpected network route') };
      }
      if (args.pageIdx === 1) return text('## Network requests\nShowing 41-41 of 41 (Page 2 of 2).\nreqid=55 GET https://private.test/api/end?token=secret [404]');
      if (args.pageIdx !== 0) return text('## Network requests\nInvalid page number provided. Showing first page.');
      const networkRequests = [
        { requestId: 7, method: 'POST', status: 'net::ERR_FAILED', url: 'https://user:pass@private.test/api/ticket?secret=1#frag' },
        { requestId: 8, method: 'GET', status: '200', url: 'https://private.test/api/ok' },
        { requestId: 9, method: 'GET', status: '503', url: 'https://private.test/metrics' },
        ...Array.from({ length: 10 }, (_, i) => ({ requestId: 10 + i, method: 'GET', status: '404', url: 'https://private.test/api/missing' })),
      ];
      return { ...text('## Network requests'), structuredContent: { networkRequests, pagination: { hasNextPage: true } } };
    }
    case 'close_page':
      return text(`Closed page ${args.pageId}`);
    case 'list_pages':
      if (process.env.STUB_PAGE_INVENTORY) return withPageInventory('', 2);
      if (process.env.STUB_PORT_DENIED) return { isError: true, ...text(
        "Could not connect to Chrome. Check if remote debugging is enabled.\nCause: Could not read DevToolsActivePort: permission denied.\nCause: EPERM: operation not permitted, open '/private/profile/DevToolsActivePort'"
      ) };
      return text(`- 1: https://example.com (current)\n- 2: ${clickedOrigin ?? process.env.STUB_PAGE_TWO_ORIGIN ?? 'https://agent.test'}${process.env.STUB_LOCAL_EXISTING ? '\n6: Filtered local app (http://localhost:3000/?filter=kept)' : ''}`);
    case 'take_screenshot':
      return { content: [{ type: 'text', text: 'Screenshot captured' }, { type: 'image', data: PNG, mimeType: 'image/png' }] };
    case 'evaluate_script': {
      if (args.pageId !== 2 || args.waitForStableDom !== false) return { isError: true, ...text('wrong inspection route') };
      const fixture = {
        textContent: 'Changes saved. private fixture text',
        matches: () => false,
        closest: () => null,
        getBoundingClientRect: () => ({ x: 1.24, y: 2.46, width: 48.92, height: 23 }),
      };
      const blocked = { ...fixture, contains: () => false };
      const offscreen = { ...blocked, getBoundingClientRect: () => ({ x: 500, y: 0, width: 20, height: 20 }) };
      const noBox = { ...blocked, getBoundingClientRect: () => ({ x: 0, y: 0, width: 0, height: 20 }) };
      fixture.contains = (hit) => hit === fixture;
      const document = {
        elementFromPoint: () => fixture,
        querySelector(selector) {
          if (selector === '[') throw new Error('invalid fixture selector');
          return ({ '#status': fixture, '#blocked': blocked, '#offscreen': offscreen, '#zero': noBox })[selector] ?? null;
        },
        querySelectorAll(selector) { return selector === '.row' ? [fixture, fixture] : []; },
          readyState: process.env.STUB_LOADING ? 'loading' : 'complete', title: 'private',
          documentElement: { scrollWidth: 400, clientWidth: 375, clientHeight: 640 },
          scrollingElement: { scrollTop: 119.6, scrollHeight: 1200, clientHeight: 640 },
          activeElement: { localName: 'button', value: 'private' },
          addEventListener: (name, handler) => {
            if (name === 'readystatechange' && process.env.STUB_LOADING === 'transition') {
              queueMicrotask(() => { document.readyState = 'interactive'; handler(); });
            }
          },
          removeEventListener() {},
      };
      const result = await runInNewContext(`(${args.function})()`, {
        document, setTimeout, clearTimeout,
        getComputedStyle: () => ({ visibility: 'visible', opacity: '1' }),
        innerWidth: 375, innerHeight: 640,
        performance: { getEntriesByType: () => [0, 200, 404].map((responseStatus) => ({ responseStatus, name: 'private' })) },
      }, { timeout: 100 });
      return text(`Script ran on page and returned:\n\`\`\`json\n${JSON.stringify(result)}\n\`\`\``);
    }
    case 'wait_for':
      if (process.env.STUB_CLICK_CHECK) {
        waitCount++;
        if (args.text?.[0] === 'Stale') return text('Element found. private unrelated content');
        if (['Fresh', 'Origin moved', 'Never'].includes(args.text?.[0])) {
          if (args.text[0] === 'Origin moved') clickedOrigin = 'https://other.example';
          if (args.text[0] === 'Fresh' && clickCount > 0) return text('Element found. private unrelated content');
          await new Promise((resolve) => setTimeout(resolve, args.timeout));
          return { isError: true, ...text('Timed out after waiting 150ms. Text matching is case-sensitive.') };
        }
      }
      if (process.env.STUB_COMPACT_WAIT && args.pageId === 2 && args.visible === true && args.text?.length === 1) {
        if (args.text[0] === 'Done' && args.timeout === 750) return text('Element found.\n## Latest page snapshot\nprivate unrelated content');
        if (args.text[0] === 'Hidden' && args.timeout > 0 && args.timeout <= 150) {
          await new Promise((resolve) => setTimeout(resolve, args.timeout));
          return { isError: true, ...text('Timed out after waiting 150ms. Text matching is case-sensitive. DOM text must preserve spaces and newlines.') };
        }
        if (args.text[0] === 'Dialog') return { isError: true, ...text('A dialog is open.') };
      }
      if (process.env.STUB_LOCATOR_SNAPSHOT && args.pageId === 2 && args.visible === true
        && args.timeout === 750 && args.text?.length === 1 && args.text[0] === 'Save changes') {
        return text(['Matching visible text found.', 'uid=3_1 link "Save changes"',
          'uid=3_2 button "Save changes" focusable', 'uid=3_3 button "Save changes and close"',
          'uid=3_4 button "Delete" description="Save changes"'].join('\n'));
      }
      return { isError: true, ...text('Unexpected wait request') };
    case 'take_snapshot':
      if (process.env.STUB_AFTER_FIND) {
        snapshotCount++;
        if (afterFindMode === '99_6') clickedOrigin = 'https://other.example';
        if (afterFindMode === '99_8') return { isError: true, ...text('Fixture lookup error') };
      }
      if (process.env.STUB_REGION_SNAPSHOT) {
        const snapshot = { role: 'RootWebArea', children: [
          { id: '2_3', role: 'form', name: 'Edit account', children: [
            { id: '2_4', role: 'heading', name: 'Profile' },
            { id: '2_5', role: 'textbox', name: 'Name', value: 'private value', required: true },
            ...Array.from({ length: 11 }, (_, i) => ({ id: `2_${i + 6}`, role: 'button', name: '界'.repeat(110), disabled: true })),
          ] },
          { id: '2_20', role: 'form', name: 'Sibling form', children: [
            { id: '2_21', role: 'button', name: 'Do not include sibling' },
          ] },
        ] };
        return { ...text('preformatted private text'), structuredContent: { snapshot } };
      }
      if (process.env.STUB_LOCATOR_SNAPSHOT) {
        if (args.pageId !== 2 || args.verbose !== false || Object.hasOwn(args, 'filePath')) {
          return { isError: true, ...text('wrong locator snapshot route') };
        }
        return text(['## Latest page snapshot', '  uid=2_1 button "Save changes"',
          ...Array.from({ length: 12 }, (_, i) => `  uid=2_${i + 2} button "Save changes ${'界'.repeat(140)}"`),
          '  uid=2_20 heading "Private unrelated row"', 'Save changes without an ID'].join('\n'));
      }
      return text('x'.repeat(3000));
    case 'unicode_snapshot':
      return text('x'.repeat(2047) + '€'.repeat(3));
    case 'line_snapshot':
      return text(Array(41).fill('line').join('\n'));
    case '__error__':
      return { isError: true, content: [{ type: 'text', text: 'Invalid arguments: expected pageId' }] };
    case '__fixture_counts__':
      return text(JSON.stringify({ clickCount, waitCount, ...(process.env.STUB_AFTER_FIND ? { snapshotCount } : {}) }));
    case 'slow':
      if (process.env.STUB_SIGNAL_SLOW) process.stderr.write('fixture slow started\n');
      await new Promise((r) => setTimeout(r, 2000));
      return text('finally');
    case 'exit':
      process.exit(0);
    default:
      return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] };
  }
}

const waitCancellations = new Map();
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.method === 'notifications/initialized') { initialized = true; return; }
  if (msg.method === 'notifications/cancelled') {
    const cancel = waitCancellations.get(msg.params.requestId);
    if (cancel) {
      waitCancellations.delete(msg.params.requestId);
      process.stderr.write('fixture wait cancelled\n');
      cancel();
    }
    return;
  }
  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n');
  if (msg.method === 'initialize') {
    if (process.env.STUB_NO_INIT === '1') return;
    if (process.env.STUB_NO_INIT === 'once') { delete process.env.STUB_NO_INIT; return; }
    return reply({ serverInfo: { name: 'stub-cdp', version: '0' }, capabilities: { tools: {} } });
  }
  if (!initialized) {
    return process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { message: 'not-initialized' } }) + '\n');
  }
  if (msg.method === 'tools/list') return reply({ tools });
  if (msg.method === 'tools/call' && process.env.STUB_CANCEL_WAIT &&
      msg.params.name === 'wait_for' && msg.params.arguments.text?.[0] === 'Cancel me') {
    process.stderr.write('fixture wait entered\n');
    waitCancellations.set(msg.id, () => reply(text('late synthetic reply')));
    return;
  }
  if (msg.method === 'tools/call') return call(msg.params.name, msg.params.arguments ?? {}).then(reply);
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { message: `Unknown method: ${msg.method}` } }) + '\n');
});
