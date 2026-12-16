// Synthetic replies through the registered Pi tool; no Chrome or MCP process.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import browserExtension, { callBrowser } from './index.ts';

let browserCommand, dir, server, reply, rawReply;
const requests = [];
const messages = [];
const env = new Map();
browserExtension({
  registerTool() {},
  registerCommand(_name, command) { browserCommand = command.handler; },
  sendMessage(message, options) { messages.push({ message, options }); },
});

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pi-browser-output-'));
  for (const [name, value] of Object.entries({
    TMPDIR: dir,
    CHROME_USER_DATA_DIR: dir,
    BROWSER_BRIDGE_SOCK: path.join(dir, 'test.sock'),
  })) {
    env.set(name, process.env[name]);
    process.env[name] = value;
  }
  await fs.writeFile(path.join(dir, 'DevToolsActivePort'), 'synthetic marker');
  server = net.createServer((socket) => {
    socket.setEncoding('utf8');
    let request = '';
    socket.on('data', (chunk) => {
      request += chunk;
      if (!request.endsWith('\n')) return;
      requests.push(JSON.parse(request));
      socket.end(`${rawReply ?? JSON.stringify(reply)}\n`);
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(process.env.BROWSER_BRIDGE_SOCK, resolve);
  });
});

after(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  for (const [name, value] of env) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  if (dir) {
    for (const file of await fs.readdir(dir)) await fs.unlink(path.join(dir, file));
    await fs.rmdir(dir);
  }
});

function browser(tool, args) {
  return callBrowser('synthetic', { tool, args });
}

test('redacts snapshot URL suffixes and userinfo, not UIDs, status or request arguments', async () => {
  const url = 'https://files.example.test/a.svg?X-Amz-Signature=fakeSig&X-Amz-Credential=fakeCredential';
  reply = { text: [
    `uid=2_1 link "download" url="${url}"`,
    'GET https://name:fakePassword@example.test/api?search=fakePrivateValue [200]',
    'Location: //example.test/callback#access_token=fakeToken',
    'Location: ../download?ref=fakeRef&amp;sig=fakeHtmlSig',
    'Location: ?%73ig=fakeEncodedKey',
    String.raw`"https:\/\/example.test\/a?one=fakeOne\u0026two=fakeTwo"`,
    'GET https://example.test/plain [204]',
    'ordinary text? Yes.',
  ].join('\n') };
  const result = await browser('navigate_page', { url });
  assert.deepEqual(requests.at(-1), { tool: 'navigate_page', args: { url } });
  assert.equal(result.content[0].text, [
    'uid=2_1 link "download" url="https://files.example.test/a.svg?[redacted]"',
    'GET https://[redacted]@example.test/api?[redacted] [200]',
    'Location: //example.test/callback#[redacted]',
    'Location: ../download?[redacted]',
    'Location: ?[redacted]',
    String.raw`"https:\/\/example.test\/a?[redacted]"`,
    'GET https://example.test/plain [204]',
    'ordinary text? Yes.',
  ].join('\n'));
  assert.equal(result.details.truncated, false);
});

test('redacts before byte capping, so a huge query does not cause a spill', async () => {
  reply = { text: `https://example.test/a?signature=${'S'.repeat(6000)}` };
  const result = await browser('list_network_requests');
  assert.equal(result.content[0].text, 'https://example.test/a?[redacted]');
  assert.equal(result.details.truncated, false);
});

test('redacts both sides of the cap and structured output in a private spill', async () => {
  reply = {
    text: ['https://example.test/near?token=fakeNear', ...Array(45).fill('safe row'), '/far?token=fakeFar'].join('\n'),
    structured: { ownedPage: 7, urls: ['https://example.test/final#token=fakeStructured'] },
  };
  const result = await browser('take_snapshot', { pageId: 7 });
  assert.equal(result.details.truncated, true);
  assert.equal(path.dirname(result.details.fullPath), dir);
  const full = await fs.readFile(result.details.fullPath, 'utf8');
  assert.match(result.content[0].text, /^https:\/\/example\.test\/near\?\[redacted\]/);
  assert.doesNotMatch(result.content[0].text, /fakeNear|fakeFar|fakeStructured/);
  assert.doesNotMatch(full, /fakeNear|fakeFar|fakeStructured/);
  assert.ok(full.includes('/far?[redacted]'));
  assert.deepEqual(JSON.parse(full.split('\n\nstructured: ')[1]), {
    ownedPage: 7, urls: ['https://example.test/final#[redacted]'],
  });
  assert.equal((await fs.stat(result.details.fullPath)).mode & 0o777, 0o600);
});

test('handles serialized fallback output and both MCP error paths', async () => {
  reply = { tools: [{ description: 'See https://example.test/catalog?key=fakeCatalog' }] };
  const result = await browser('__list__');
  assert.deepEqual(JSON.parse(result.content[0].text), {
    tools: [{ description: 'See https://example.test/catalog?[redacted]' }],
  });
  reply = { isError: true, text: 'Error: Request to https://example.test/a?key=fakeError failed' };
  await assert.rejects(browser('evaluate_script'), { message: 'Error: Request to https://example.test/a?[redacted] failed' });
  reply = { error: 'failed https://example.test/a?key=fakeCode' };
  await assert.rejects(browser('wait_for'), { message: 'failed https://example.test/a?[redacted]' });
  reply = { error: 'timeout', remedy: 'Check https://example.test/a#fakeRemedy' };
  await assert.rejects(browser('wait_for'), {
    message: 'timeout: The bridge did not answer within the request timeout; the action may have run. Inspect the task tab and resulting state before retrying, especially after a click or submit. (Check https://example.test/a#[redacted])',
  });
});

test('invalid bridge JSON does not echo a raw snippet', async () => {
  rawReply = 'https://example.test/?token=fakeMalformed';
  try {
    await assert.rejects(browser('list_pages'), { message: 'browser: unreadable bridge reply' });
  } finally {
    rawReply = undefined;
  }
});

test('blocks direct text writes without contacting the bridge', async () => {
  const count = requests.length;
  for (const tool of ['take_snapshot', 'evaluate_script']) {
    await assert.rejects(browser(tool, { filePath: path.join(dir, 'unredacted') }), /omit filePath/);
  }
  assert.equal(requests.length, count);
});

test('browser pages is a selectable local picker, including rows beyond the inline cap', async () => {
  const prompts = [];
  const ui = {
    select: async (title, options) => { prompts.push({ title, options }); return undefined; },
    editor: () => assert.fail('tab list must not open in the editor'),
    notify() {},
  };
  reply = { text: ['## Pages', '7: https://example.test/private?token=fake', '## Extension Service Workers', '81: chrome-extension://ignored/tab', 'owned pages: []'].join('\n') };
  await browserCommand('pages', { ui, hasUI: true, mode: 'tui' });
  assert.deepEqual(requests.at(-1), { tool: 'list_pages', args: {} });
  assert.deepEqual(prompts.at(-1).options, ['7: https://example.test/private?[redacted]']);
  reply = { text: Array.from({ length: 45 }, (_, index) => `${index + 1}: https://example.test/?token=fake`).join('\n') };
  await browserCommand('pages', { ui, hasUI: true, mode: 'tui' });
  assert.equal(prompts.at(-1).options.length, 45);
  assert.equal(prompts.at(-1).options.at(-1), '45: https://example.test/?[redacted]');
  assert.equal(messages.length, 0);
});

test('a chosen tab requires a separate action and the grant keeps confirmation', async () => {
  const menus = [];
  const confirmations = [];
  const notices = [];
  const ui = {
    select: async (_title, options) => { menus.push(options); return menus.length === 1 ? options[0] : 'Grant to this session'; },
    confirm: async (title, body) => { confirmations.push({ title, body }); return false; },
    editor: () => assert.fail('never edit a tab picker'),
    notify: (notice) => notices.push(notice),
  };
  const start = requests.length;
  reply = { text: '3: Portfolio (http://localhost:3000/)' };
  await browserCommand('pages', { ui: {
    ...ui, select: async (title, options) => {
      const selection = await ui.select(title, options);
      if (menus.length === 2) reply = { text: 'http://localhost:3000' };
      return selection;
    },
  }, hasUI: true, mode: 'tui' });
  assert.deepEqual(menus[1], ['Grant to this session', 'Save screenshot locally']);
  assert.deepEqual(requests.slice(start).map((r) => r.tool), ['list_pages', '__target__']);
  assert.match(confirmations[0].body, /Tab 3 · http:\/\/localhost:3000/);
  assert.deepEqual(notices, []);
  assert.equal(messages.length, 0);
});

test('browser captures attach only on request', async () => {
  const edits = [];
  const ui = {
    editor: () => assert.fail('capture result is read-only'),
    custom: async (factory) => new Promise((resolve) => {
      const panel = factory({ terminal: { rows: 24 }, requestRender() {} }, { fg: (_color, value) => value }, {}, resolve);
      edits.push(panel.render(240)[1]);
      panel.handleInput('\r');
    }),
    confirm: async () => true, notify() {},
  };
  const data = (await sharp({ create: { width: 960, height: 720, channels: 3, background: 'red' } }).png().toBuffer()).toString('base64');
  const captureReply = { images: [{ mimeType: 'image/png', data }] };
  reply = { text: '7: https://example.test/' };
  await browserCommand('pages', { hasUI: true, mode: 'tui', ui: {
    ...ui,
    select: async (title, options) => {
      if (title === 'Choose a Chrome tab') return options[0];
      reply = captureReply;
      return 'Save screenshot locally';
    },
  } });
  assert.deepEqual(requests.at(-1), { tool: 'take_screenshot', args: { pageId: 7, format: 'png' } });
  assert.equal(messages.length, 0);
  assert.equal(path.extname(edits.at(-1)), '.png');
  await browserCommand('capture 7 attach', { ui, model: { input: ['text'] } });
  assert.equal(messages.length, 0);
  await browserCommand('capture 7 attach', { ui, model: { input: ['image'], inputLimits: { images: { resize: { maxWidth: 320, maxHeight: 320 } } } } });
  assert.deepEqual(requests.at(-1), { tool: 'take_screenshot', args: { pageId: 7, format: 'png' } });
  assert.deepEqual(messages.at(-1).options, { deliverAs: 'nextTurn' });
  const [attachment] = messages.at(-1).message.content;
  assert.equal(attachment.type, 'image');
  const { width, height } = await sharp(Buffer.from(attachment.data, 'base64')).metadata();
  assert.equal(width, 320);
  assert.equal(height, 240);
});
