import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import browserExtension, { callBrowser } from '../../extensions/chrome-devtools-mcp/index.ts';

const stub = path.join(import.meta.dirname, '../fixtures/stub-chrome-devtools-mcp.mjs');
const manifest = new URL('../../extensions/chrome-devtools-mcp/pi-tools.json', import.meta.url);

test('browser tool: armed check, bridge startup, results, errors and stop', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-tool-'));
  const sock = path.join(dir, 'bridge.sock');
  const port = path.join(dir, 'DevToolsActivePort');
  const saved = {};
  for (const [key, value] of Object.entries({ CHROME_USER_DATA_DIR: dir, BROWSER_BRIDGE_SOCK: sock, MCP_BIN: stub, TMPDIR: dir })) {
    saved[key] = process.env[key];
    process.env[key] = value;
  }
  let tool, command, active = ['read', 'write'];
  browserExtension({
    registerTool: (def) => { tool = def; assert.equal(def.defaultActive, false, 'inactive in top-level sessions: zero prompt tokens'); },
    registerCommand: (_name, def) => { command = def; },
    getActiveTools: () => active,
    setActiveTools: (next) => { active = next; },
  });
  const call = (toolName, args = {}) => callBrowser('test', { tool: toolName, args });
  let notice;
  const stop = () => command.handler('stop', { ui: { notify: (text) => { notice = text; } } });
  const artifacts = [];
  t.after(async () => {
    await stop();
    for (const file of artifacts) { if (fs.existsSync(file)) fs.unlinkSync(file); }
    if (fs.existsSync(port)) fs.unlinkSync(port);
    if (fs.existsSync(sock)) fs.unlinkSync(sock);
    for (const name of fs.readdirSync(dir).filter((name) => name.startsWith('pi-browser-'))) {
      const logDir = path.join(dir, name);
      fs.unlinkSync(path.join(logDir, 'bridge.log'));
      fs.rmdirSync(logDir);
    }
    fs.rmdirSync(dir);
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(manifest, 'utf8')).tools, ['browser']);
  await assert.rejects(call('list_pages'), /not-armed:.*chrome:\/\/inspect/);
  assert.equal(fs.existsSync(sock), false);
  fs.writeFileSync(port, 'test');
  const pages = await call('list_pages');
  assert.match(pages.content[0].text, /owned/);
  const logs = fs.readdirSync(dir).filter((name) => name.startsWith('pi-browser-'));
  assert.equal(logs.length, 1);
  const logDir = path.join(dir, logs[0]);
  assert.equal(fs.statSync(logDir).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(logDir, 'bridge.log')).mode & 0o777, 0o600);
  const snapshot = await call('take_snapshot');
  assert.equal(snapshot.details.truncated, true);
  artifacts.push(snapshot.details.fullPath);
  assert.equal(fs.readFileSync(snapshot.details.fullPath, 'utf8'), 'x'.repeat(3000));
  const unicode = await call('unicode_snapshot');
  artifacts.push(unicode.details.fullPath);
  assert.ok(!unicode.content[0].text.includes('\ufffd'));
  assert.equal(fs.readFileSync(unicode.details.fullPath, 'utf8'), 'x'.repeat(2047) + '€'.repeat(3));
  const lines = await call('line_snapshot');
  artifacts.push(lines.details.fullPath);
  assert.equal(lines.details.truncated, true);
  assert.equal(lines.content[0].text.split('\n').filter((line) => line === 'line').length, 40);
  const screenshot = await call('take_screenshot');
  artifacts.push(...screenshot.details.images);
  assert.equal(fs.readFileSync(screenshot.details.images[0]).subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  await assert.rejects(call('__error__'), /Invalid arguments: expected pageId/);
  await assert.rejects(call('close_page', { pageId: 1 }), /not-owned.*takeover:true/);
  // /browser on | off, the /subagents pattern.
  assert.equal(active.includes('browser'), false);
  const ui = (text) => ({ ui: { notify: (t) => { notice = t; } } });
  await command.handler('on', ui());
  assert.equal(active.includes('browser'), true);
  assert.match(notice, /activated/);
  const context = { hasUI: true, mode: 'tui', ui: { notify: (t) => { notice = t; }, confirm: async () => true } };
  const agent = (toolName, args, ctx = context) => tool.execute('model', { tool: toolName, args }, undefined, undefined, ctx);
  await assert.rejects(agent('take_snapshot', { pageId: 1 }), /browser-tab-not-granted/);
  await command.handler('grant 1', context);
  assert.match(notice, /Tab available/);
  const granted = await agent('take_snapshot', { pageId: 1 });
  artifacts.push(granted.details.fullPath);
  assert.equal(granted.details.truncated, true);
  await assert.rejects(agent('close_page', { pageId: 1 }, { ...context, ui: { confirm: async () => false } }), /declined/);
  await assert.rejects(agent('evaluate_script', { pageId: 1, sourcePath: 'ignored' }), /local workflow/);
  await command.handler('pause', context);
  await assert.rejects(agent('take_snapshot', { pageId: 1 }), /paused/);
  await command.handler('resume', context);
  await command.handler('', ui());
  assert.match(notice, /browser tool active/);
  await command.handler('bogus', ui());
  assert.match(notice, /^Usage: \/browser on \| off/);
  await command.handler('off', ui());
  assert.equal(active.includes('browser'), false);
  assert.match(notice, /^Chrome released; browser tool deactivated/);
  await stop();
  assert.equal(notice, 'Chrome released');
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(fs.existsSync(sock), false);
});

test('browser timeout advises inspecting state before retrying', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-timeout-'));
  const sock = path.join(dir, 'bridge.sock');
  const previousDir = process.env.CHROME_USER_DATA_DIR;
  const previousSock = process.env.BROWSER_BRIDGE_SOCK;
  process.env.CHROME_USER_DATA_DIR = dir;
  process.env.BROWSER_BRIDGE_SOCK = sock;
  fs.writeFileSync(path.join(dir, 'DevToolsActivePort'), 'test');
  const server = net.createServer((connection) => {
    connection.once('data', () => connection.end(JSON.stringify({ error: 'timeout' }) + '\n'));
  });
  await new Promise((resolve, reject) => server.listen(sock, resolve).once('error', reject));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (fs.existsSync(sock)) fs.unlinkSync(sock);
    fs.unlinkSync(path.join(dir, 'DevToolsActivePort'));
    fs.rmdirSync(dir);
    if (previousDir === undefined) delete process.env.CHROME_USER_DATA_DIR; else process.env.CHROME_USER_DATA_DIR = previousDir;
    if (previousSock === undefined) delete process.env.BROWSER_BRIDGE_SOCK; else process.env.BROWSER_BRIDGE_SOCK = previousSock;
  });
  await assert.rejects(callBrowser('test', { tool: 'click', args: {} }), /action may have run.*Inspect.*before retrying/);
});

test('browser tool registers active in subagent sessions (ui-verifier tools: browser)', () => {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e',
    "import ext from './extensions/chrome-devtools-mcp/index.ts'; ext({ registerTool: (d) => console.log(d.defaultActive), registerCommand() {} });"],
  { env: { ...process.env, PI_SUBAGENT_NAME: 'ui-verifier' }, encoding: 'utf8' }).trim();
  assert.equal(out, 'true');
});
