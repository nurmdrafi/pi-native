import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import browserExtension from '../../extensions/chrome-devtools-mcp/index.ts';

const stub = path.join(import.meta.dirname, '../fixtures/stub-chrome-devtools-mcp.mjs');
const manifest = new URL('../../extensions/chrome-devtools-mcp/pi-tools.json', import.meta.url);

test('browser tool: armed check, bridge startup, results, errors and stop', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-tool-'));
  const sock = path.join(dir, 'bridge.sock');
  const port = path.join(dir, 'DevToolsActivePort');
  const saved = {};
  for (const [key, value] of Object.entries({ CHROME_USER_DATA_DIR: dir, BROWSER_BRIDGE_SOCK: sock, MCP_BIN: stub })) {
    saved[key] = process.env[key];
    process.env[key] = value;
  }
  let tool, command;
  browserExtension({ registerTool: (def) => { tool = def; }, registerCommand: (_name, def) => { command = def; } });
  const call = (toolName, args = {}) => tool.execute('test', { tool: toolName, args });
  let notice;
  const stop = () => command.handler('stop', { ui: { notify: (text) => { notice = text; } } });
  const artifacts = [];
  t.after(async () => {
    await stop();
    for (const file of artifacts) { if (fs.existsSync(file)) fs.unlinkSync(file); }
    if (fs.existsSync(port)) fs.unlinkSync(port);
    if (fs.existsSync(sock)) fs.unlinkSync(sock);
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
  await stop();
  assert.equal(notice, 'browser released');
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(fs.existsSync(sock), false);
});
