import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createBridge, extractPageId } from '../../extensions/chrome-devtools-mcp/bridge-core.mjs';

test('extracts the selected new page instead of an existing page or a URL number', () => {
  const text = '## Pages\n1: Existing (https://example.test/123)\n9: Example Domain (https://example.com/) [selected]';
  assert.equal(extractPageId({ text }), 9);
});

test('live-shaped new_page responses allow navigation and are recorded as owned', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-live-shape-'));
  const sockPath = path.join(dir, 'bridge.sock');
  process.env.STUB_LIVE_SHAPE = '1';
  const bridge = createBridge({ sockPath, mcpBin: path.join(import.meta.dirname, '../fixtures/stub-chrome-devtools-mcp.mjs') });
  await bridge.listen();
  t.after(() => { bridge.close(); delete process.env.STUB_LIVE_SHAPE; if (fs.existsSync(sockPath)) fs.unlinkSync(sockPath); fs.rmdirSync(dir); });
  const ask = (tool, args = {}) => new Promise((resolve, reject) => {
    const socket = net.createConnection(sockPath);
    let data = '';
    socket.on('connect', () => socket.write(JSON.stringify({ tool, args }) + '\n'));
    socket.on('data', (chunk) => { data += chunk; if (data.includes('\n')) { socket.end(); resolve(JSON.parse(data.split('\n')[0])); } });
    socket.on('error', reject);
  });
  const navigation = await ask('navigate_page', { url: 'https://example.com' });
  assert.equal(navigation.structured?.ownedPage, 2);
  assert.equal((await ask('close_page', { pageId: 2 })).error, undefined);
  await ask('new_page', { url: 'https://example.com' });
  assert.equal((await ask('close_page', { pageId: 3 })).error, undefined);
});
