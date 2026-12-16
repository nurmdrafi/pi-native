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
import browserExtension from '../extensions/chrome-devtools-mcp/index.ts';

const executable = process.argv[2];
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
const server = createServer((_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end('<!doctype html><meta charset="utf-8"><title>Smoke fixture</title>' +
    '<style>body{margin:0}main{width:125vw;height:200vh}</style>' +
    '<main><h1>Browser bridge fixture</h1></main>');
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
  for (let i = 0; i < 100 && !port; i++) {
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
  const context = { mode: 'tui', hasUI: true, ui: {
    confirm: async (title, summary) => {
      assert.ok(summary.includes(origin), 'approve only the fixture origin');
      approvalPrompts.push(title);
      return true;
    },
  } };
  const exec = (tool, args) => browser.execute(tool, { tool, args }, AbortSignal.timeout(20_000), undefined, context);
  const opened = await exec('new_page', { url: origin });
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
  await exec('close_page', { pageId });
  assert.equal(approvalPrompts.length, 2, 'Closing still requires approval');
  console.log(JSON.stringify({ chrome: 'isolated', opened: true, ready: dto.ready,
    horizontalOverflow: dto.horizontalOverflow, scrollRange: dto.verticalScroll[1],
    screenshot: 'local PNG', approvals: approvalPrompts.length, closed: true }));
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
