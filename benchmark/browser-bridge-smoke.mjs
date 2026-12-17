// Opt-in lab test: launch a dedicated browser with an empty profile and drive
// only the synthetic HTTP page through Pi's registered Chromium MCP tool.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { createBridge } from '../extensions/chrome-devtools-mcp/bridge-core.mjs';
import browserExtension from '../extensions/chrome-devtools-mcp/runtime.ts';

const executable = process.argv[2];
const modelAB = process.argv[3] === "--model-ab" ? process.argv[4] : undefined;
if (process.argv[3] && !modelAB) throw new Error("Expected --model-ab followed by the installed Pi SDK entry.");
if (!executable) {
  console.error('Usage: node benchmark/browser-bridge-smoke.mjs <Chrome or Headless Shell executable>');
  process.exit(2);
}
const root = await mkdtemp(join(tmpdir(), 'pi-cdp-'));
// Keep screenshot files, browser state, and the Unix socket inside the
// benchmark's own directory. No production bridge is addressed.
process.env.TMPDIR = root;
const profile = join(root, 'profile');
const sockPath = join(root, 'bridge.sock');
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    res.writeHead(url.pathname === '/api/fail' ? 503 : 200, { 'Content-Type': 'text/plain' });
    res.end('synthetic');
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!doctype html><meta charset="utf-8"><title>Smoke fixture</title>
    <style>
      body{margin:0}main{width:125vw;height:200vh}
      #covered-box{position:relative;width:140px;margin-top:12px}
      #cover{position:absolute;inset:0;z-index:1;background:#fff}
      dialog{position:static;margin:0}
    </style>
    <main><h1>Browser bridge fixture</h1>
      <section aria-label="Fixture drafts">
        <button id="replace">Replace target</button>
        <button id="target">Save draft</button>
      </section>
      <div id="covered-box"><button id="covered">Blocked action</button><div id="cover"></div></div>
      <form aria-label="Fixture preferences">
        <label>Display name <input value="synthetic private value"></label>
        <button id="update-preferences" type="button" aria-describedby="pref-hint">Update preferences</button>
        <span id="pref-hint" hidden>Unrelated fixture hint</span>
        <p id="preference-result" role="status">Preferences unchanged</p>
      </form>
${modelAB ? '' : `      <form aria-label="Secondary preferences"><button id="wrong-preferences" type="button">Update preferences</button></form>
      <button id="single-count">Count one click</button><p id="click-count">Clicks: 0</p>
      <button id="delayed-confirmation">Trigger delayed result</button><p id="delayed-result" hidden>New result is ready</p>
      <button id="redirect-fixture">Switch fixture origin</button>
      <dialog open aria-label="Outer fixture dialog">
        <button>Apply changes</button>
        <dialog open aria-label="Inner fixture dialog"><button>Apply changes</button></dialog>
      </dialog>
`}
      <p id="state">Fresh state</p>
      <p id="network">Loading fixture requests</p><p hidden>Hidden fixture status</p>
    </main>
    <script>
      const state = document.getElementById('state');
      document.getElementById('update-preferences').onclick = () => {
        document.getElementById('preference-result').textContent = 'Preferences updated';
      };
      const countButton = document.getElementById('single-count');
      if (countButton) {
        let count = 0;
        countButton.onclick = () => { document.getElementById('click-count').textContent = 'Clicks: ' + ++count; };
        document.getElementById('delayed-confirmation').onclick = () => {
          setTimeout(() => { document.getElementById('delayed-result').hidden = false; }, 120);
        };
        document.getElementById('redirect-fixture').onclick = () => {
          const next = new URL(location.href);
          next.hostname = 'localhost';
          location.href = next.href;
        };
      }
      const wrongPreferences = document.getElementById('wrong-preferences');
      if (wrongPreferences) wrongPreferences.onclick = () => {
        document.getElementById('preference-result').textContent = 'Wrong preferences updated';
      };
      const target = document.getElementById('target');
      document.getElementById('replace').onclick = () => {
        const next = target.cloneNode();
        next.textContent = 'Save draft';
        next.onclick = () => { state.textContent = 'Saved replacement'; };
        target.replaceWith(next);
        state.textContent = 'Replaced without reload';
        document.getElementById('replace').disabled = true;
      };
      Promise.all([...Array.from({ length: 18 }, (_, i) => fetch('/api/item/' + i + '?payload=' + 'a'.repeat(80))),
        fetch('/api/fail?secret=never-in-summary#fragment')])
        .then(() => { document.getElementById('network').textContent = 'Fixture requests complete'; });
    </script>`);
});
let chrome, bridge, chromeExited;
const stderr = [];
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  chrome = spawn(executable, ['--headless', '--disable-background-networking',
    '--disable-component-update', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let launchError;
  chromeExited = new Promise((resolve) => {
    chrome.once('error', (error) => { launchError = error; resolve(); });
    chrome.once('close', resolve);
  });
  chrome.stderr.on('data', (chunk) => { if (stderr.length < 10) stderr.push(String(chunk).slice(0, 240)); });
  let port;
  for (let i = 0; i < 250 && !port; i++) {
    if (launchError) throw launchError;
    if (chrome.exitCode != null) throw new Error('Isolated Chrome exited during startup.');
    try {
      const file = await readFile(join(profile, 'DevToolsActivePort'), 'utf8');
      const candidate = Number(file.split('\n', 1)[0]);
      if (Number.isInteger(candidate) && candidate > 0 && candidate <= 65535) port = candidate;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (!port) await delay(100);
  }
  if (!port) throw new Error('Isolated Chrome did not start a local DevTools listener.');
  process.env.CHROME_USER_DATA_DIR = profile;
  process.env.BROWSER_BRIDGE_SOCK = sockPath;
  bridge = createBridge({ sockPath, pendingMs: 15_000, timeoutMs: 15_000,
    errFile: join(root, 'mcp.log'),
    args: ['--browserUrl=http://127.0.0.1:' + port, '--usageStatistics=false', '--no-performance-crux'] });
  await bridge.listen();

  const tools = [];
  const extension = new Proxy({}, {
    get: (_, prop) => prop === 'registerTool' ? (tool) => tools.push(tool) : () => {},
  });
  browserExtension(extension);
  const browser = tools.find((tool) => tool.name === 'browser');
  const approvalPrompts = [];
  const choices = [];
  let reuseTab;
  const context = { mode: 'tui', hasUI: true, ui: {
    select: async (title, options) => {
      choices.push({ title, options });
      assert.ok(options.includes(`Reuse tab ${reuseTab}`));
      return `Reuse tab ${reuseTab}`;
    },
    confirm: async (title, summary) => {
      assert.ok(summary.includes(origin), 'approve only the fixture origin');
      approvalPrompts.push(title);
      return true;
    },
  } };
  const exec = (tool, args) => browser.execute(tool, { tool, args }, AbortSignal.timeout(20_000), undefined, context);
  if (modelAB) {
    const { runBrowserModelAB } = await import('./browser-model-ab.mjs');
    console.log(JSON.stringify(await runBrowserModelAB({ sdkPath: modelAB, exec, origin, compactOnly: process.argv.includes("--compact-only") })));
  } else {
  const opened = await exec('new_page', { url: origin + '/?filter=one' });
  const openedText = opened.content[0].text;
  const pageId = Number(openedText.match(/"ownedPage":(\d+)/)?.[1]);
  assert.ok(Number.isSafeInteger(pageId), 'Open returned a task tab ID');
  assert.doesNotMatch(openedText, /## Pages|about:blank/);

  const inspected = await exec('__inspect__', { pageId, waitForReadyMs: 3000 });
  const dto = JSON.parse(inspected.content[0].text.match(/\x60\x60\x60json\s*([\s\S]*?)\x60\x60\x60/)?.[1] ?? '{}');
  assert.ok(['interactive', 'complete'].includes(dto.ready));
  assert.ok(dto.horizontalOverflow > 0);
  assert.ok(dto.verticalScroll[1] > 0);
  assert.equal(approvalPrompts.length, 1, 'Compact inspection has no added approval');
  const capture = await exec('take_screenshot', { pageId, format: 'png' });
  try {
    assert.ok(capture.details.images?.length, 'Screenshot was saved locally');
    assert.ok(capture.content.every((item) => item.type === 'text'), 'Nothing inlined as a model image');
    const png = await readFile(capture.details.images[0]);
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
  } finally {
    for (const file of capture.details.images ?? []) await rm(file, { force: true });
  }
  const firstSnapshot = await exec('take_snapshot', { pageId });
  const body = firstSnapshot.content[0].text;
  const uid = (text, label) => {
    const match = text.split('\n').find((line) => line.includes(`button "${label}"`))?.match(/uid=(\d+_\d+)/);
    assert.ok(match, `Expected button ${label}`);
    return match[1];
  };
  const oldUid = uid(body, 'Save draft');
  const replaceUid = uid(body, 'Replace target');
  await exec('click', { pageId, uid: replaceUid });
  await assert.rejects(exec('click', { pageId, uid: oldUid }), /(?:Stale element|did not become interactive).*__find__ once/);
  const found = await exec('__find__', {
    pageId, text: 'Save draft', role: 'button', exact: true, within: { role: 'region', name: 'Fixture drafts' },
  });
  const newUid = uid(found.content[0].text, 'Save draft');
  assert.notEqual(newUid, oldUid);
  await exec('click', { pageId, uid: newUid });
  const values = (result) => JSON.parse(result.content[0].text.match(/\x60\x60\x60json\s*([\s\S]*?)\x60\x60\x60/)?.[1] ?? 'null');

  const sibling = await exec('new_page', { url: origin + '/?filter=two' });
  const siblingId = Number(sibling.content[0].text.match(/"ownedPage":(\d+)/)?.[1]);
  assert.ok(Number.isSafeInteger(siblingId) && siblingId !== pageId);
  reuseTab = pageId;
  const reused = await exec('navigate_page', { url: origin });
  assert.match(reused.content[0].text, new RegExp(`Reused tab ${pageId}.*without navigating or reloading`));
  assert.equal(choices.length, 1);
  assert.ok(choices[0].options.includes(`Reuse tab ${siblingId}`));
  assert.match(choices[0].title, /Multiple tabs match/);
  const stopWait = new AbortController();
  const activeWait = browser.execute('cancel-wait', {
    tool: '__wait__', args: { pageId, text: 'Nonexistent fixture text', waitMs: 5000 },
  }, stopWait.signal, undefined, context);
  const cancelled = assert.rejects(activeWait, /Operation aborted/);
  await delay(500);
  stopWait.abort();
  await cancelled;
  // The wait can still be winding down inside Chrome. A different tab must
  // not be held up by that tab's wait or require new permission.
  const nextStart = performance.now();
  assert.match((await exec('__inspect__', { pageId: siblingId })).content[0].text, /"ready"/);
  const otherTabAfterCancelMs = Math.round(performance.now() - nextStart);
  assert.ok(otherTabAfterCancelMs < 3000, 'another tab was inspectable before the old deadline');

  const region = await exec('__region__', { pageId, role: 'form', name: 'Fixture preferences' });
  assert.match(region.content[0].text, /uid=\d+_\d+ textbox "Display name".*uid=\d+_\d+ button "Update preferences"/s);
  assert.doesNotMatch(region.content[0].text, /private value|Blocked action/);
  const query = { pageId, text: 'Update preferences', role: 'button', exact: true };
  assert.match((await exec('__find__', query)).content[0].text, /2 of 2/);
  await assert.rejects(exec('__find__', { ...query, within: { role: 'form' } }), /browser-region-ambiguous/);
  const labelOnly = await exec('__find__', { ...query, within: { role: 'form', name: 'Fixture preferences' } });
  assert.match(labelOnly.content[0].text, /1 of 1/);
  const confirmedClick = await exec('click', {
    pageId, uid: uid(labelOnly.content[0].text, 'Update preferences'), expectText: 'Preferences updated',
  });
  assert.equal(confirmedClick.content[0].text, 'Clicked once. Expected text is visible.');
  const nested = await exec('__find__', {
    pageId, role: 'button', text: 'Apply changes', exact: true, within: { role: 'dialog', name: 'Inner fixture dialog' },
  }).catch(async (error) => {
    const snapshot = await exec('take_snapshot', { pageId });
    throw new Error(snapshot.content[0].text.split('\n').filter((line) => /dialog|Apply changes/.test(line)).join('\n'), { cause: error });
  });
  assert.match(nested.content[0].text, /1 of 1/);
  assert.match(labelOnly.content[0].text, /uid=\d+_\d+ button "Update preferences"/);
  assert.doesNotMatch(labelOnly.content[0].text, /Unrelated fixture hint|description|private value/);
  const notALabel = await exec('__find__', { pageId, text: 'Unrelated fixture hint', role: 'button' });
  assert.match(notALabel.content[0].text, /No matching snapshot elements/);
  const countLabel = await exec('__find__', { pageId, role: 'button', text: 'Count one click', exact: true });
  const staleClick = await exec('click', {
    pageId, uid: uid(countLabel.content[0].text, 'Count one click'), expectText: 'Clicks: 0', expectNewText: true,
  });
  assert.equal(staleClick.content[0].text, 'No click sent. Expected text is already visible.');
  const refreshedCount = await exec('__find__', { pageId, role: 'button', text: 'Count one click', exact: true });
  const timedClick = await exec('click', {
    pageId, uid: uid(refreshedCount.content[0].text, 'Count one click'), expectText: 'Nonexistent confirmation', expectNewText: true, waitMs: 200,
  });
  assert.match(timedClick.content[0].text, /not visible before timeout/);
  const state = values(await exec('__probe__', { pageId, checks: [
    { selector: '#state', kind: 'textIncludes', text: 'Saved replacement' },
    { selector: '#covered', kind: 'centerHit' },
    { selector: '#covered', kind: 'enabled' },
    { selector: '#preference-result', kind: 'textIncludes', text: 'Wrong preferences updated' },
    { selector: '#click-count', kind: 'textIncludes', text: 'Clicks: 1' },
  ] }));
  assert.deepEqual(state, [true, 'blocked', true, false, true]);
  const delayedLabel = await exec('__find__', { pageId, role: 'button', text: 'Trigger delayed result', exact: true });
  const delayedClick = await exec('click', {
    pageId, uid: uid(delayedLabel.content[0].text, 'Trigger delayed result'), expectText: 'New result is ready', expectNewText: true,
  });
  assert.match(delayedClick.content[0].text, /not observed before the click and is visible now/);
  const rawWait = await exec('wait_for', { pageId, text: ['Fixture requests complete'], visible: true, timeout: 3000 });
  const compactWait = await exec('__wait__', { pageId, text: 'Fixture requests complete' });
  assert.equal(compactWait.content[0].text, 'Visible text found.');
  const hiddenWait = await exec('__wait__', { pageId, text: 'Hidden fixture status', waitMs: 200 });
  assert.equal(hiddenWait.content[0].text, 'Visible text not found before timeout.');
  const rawNetwork = await exec('list_network_requests', { pageId, resourceTypes: ['fetch'] });
  const summary = await exec('__network__', { pageId, resourceTypes: ['fetch'], status: 'failed', pathIncludes: '/api/' });
  const networkText = summary.content[0].text;
  assert.match(networkText, /1 of 1 matches.*\[503\] \/api\/fail/s);
  assert.doesNotMatch(networkText, /never-in-summary|127\.0\.0\.1/);
  assert.ok(!summary.details.truncated);
  const bytes = (result) => Buffer.byteLength(result.content[0].text);
  assert.ok(bytes(summary) < bytes(rawNetwork));
  await exec('close_page', { pageId: siblingId });
  await exec('close_page', { pageId });
  const redirectTab = await exec('new_page', { url: origin });
  const redirectId = Number(redirectTab.content[0].text.match(/"ownedPage":(\d+)/)?.[1]);
  assert.ok(Number.isSafeInteger(redirectId));
  const redirectLabel = await exec('__find__', { pageId: redirectId, role: 'button', text: 'Switch fixture origin', exact: true });
  const redirect = await exec('click', {
    pageId: redirectId, uid: uid(redirectLabel.content[0].text, 'Switch fixture origin'), expectText: 'Browser bridge fixture',
  });
  assert.match(redirect.content[0].text, /Confirmation stopped because the tab changed origin/);
  await assert.rejects(exec('__inspect__', { pageId: redirectId }), /browser-origin-changed/);
  assert.equal(approvalPrompts.length, 6, 'Site, three DevTools reads, and two close approvals');
  console.log(JSON.stringify({ chrome: 'isolated', ready: dto.ready, screenshot: 'local PNG',
    duplicateTabs: 'chosen tab kept its state', staleElement: 'failed safely, then recovered',
    coveredElement: state[1], clickConfirmation: 'success, stale text skipped, delayed text found, timeout without replay, origin change skipped', scopedLookup: 'right form, nested dialog, refreshed stale UID', otherTabAfterCancelMs, regionBytes: bytes(region), waitBytes: { before: bytes(rawWait), compact: bytes(compactWait) }, networkBytes: { before: bytes(rawNetwork), compact: bytes(summary) },
    rawNetworkTruncated: rawNetwork.details.truncated, approvals: approvalPrompts.length, closed: true }));
  }
} catch (error) {
  const mcpLog = await readFile(join(root, 'mcp.log'), 'utf8').catch(() => '');
  if (mcpLog) console.error(mcpLog.slice(0, 600));
  if (stderr.length && !bridge) console.error(stderr.join('').slice(0, 600));
  throw error;
} finally {
  bridge?.close();
  if (chrome && chrome.exitCode == null && chrome.signalCode == null) chrome.kill();
  await Promise.race([chromeExited ?? Promise.resolve(), delay(1500, undefined, { ref: false })]);
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true, force: true });
}
