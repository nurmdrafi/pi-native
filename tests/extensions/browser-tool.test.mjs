import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import browserExtension, { callBrowser } from '../../extensions/chrome-devtools-mcp/runtime.ts';

const stub = path.join(import.meta.dirname, '../fixtures/stub-chrome-devtools-mcp.mjs');
const manifest = new URL('../../extensions/chrome-devtools-mcp/pi-tools.json', import.meta.url);

test('browser tool: armed check, bridge startup, results, errors and stop', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-tool-'));
  const sock = path.join(dir, 'bridge.sock');
  const port = path.join(dir, 'DevToolsActivePort');
  const saved = {};
  for (const [key, value] of Object.entries({ CHROME_USER_DATA_DIR: dir, BROWSER_BRIDGE_SOCK: sock, MCP_BIN: stub, TMPDIR: dir, STUB_PAGE_TWO_ORIGIN: 'http://localhost:3000', STUB_LOCAL_EXISTING: '1' })) {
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
  await assert.rejects(callBrowser('aborted', { tool: 'list_pages' }, AbortSignal.abort()), /Operation aborted/);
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
  assert.match(snapshot.content[0].text, /__find__.*__region__.*Do not repeat/);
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
  assert.match(notice, /activated.*\/skill:browser-tools/);
  const context = { hasUI: true, mode: 'tui', ui: { notify: (t) => { notice = t; }, confirm: async () => true } };
  const agent = (toolName, args, ctx = context) => tool.execute('model', { tool: toolName, args }, undefined, undefined, ctx);
  await assert.rejects(agent('take_snapshot', { pageId: 1 }), /browser-tab-not-granted:.*list_pages.*grant/);
  await command.handler('grant 1', context);
  assert.match(notice, /Tab and routine site actions available/);
  const granted = await agent('take_snapshot', { pageId: 1 });
  artifacts.push(granted.details.fullPath);
  assert.equal(granted.details.truncated, true);
  const prompts = [];
  const approve = { ...context, ui: { ...context.ui, confirm: async (title, prompt) => { prompts.push([title, prompt]); return true; } } };
  const decline = { ...context, ui: { ...context.ui, confirm: async () => false } };
  const local = 'http://localhost:3000';
  const chosen = [];
  const chooser = { ...approve, ui: { ...approve.ui, select: async (title, options) => {
    chosen.push([title, options]); return 'Reuse tab 6';
  } } };
  await assert.rejects(agent('navigate_page', { url: local }, { ...decline, ui: { ...decline.ui, select: async () => undefined } }), /declined/);
  await assert.rejects(agent('click', { pageId: 6, uid: 'fixture-filter' }, decline), /browser-tab-not-granted/);
  await assert.rejects(agent('navigate_page', { url: local }, { ...decline, ui: {
    ...decline.ui, select: async () => {
      await command.handler('pause', context);
      await command.handler('resume', context);
      return 'Reuse tab 6';
    },
  } }), /approval expired before dispatch/);
  await assert.rejects(agent('click', { pageId: 6, uid: 'fixture-filter' }, decline), /browser-tab-not-granted/);
  const reused = await agent('navigate_page', { url: local }, chooser);
  assert.match(reused.content[0].text, /Reused tab 6.*without navigating or reloading/);
  assert.doesNotMatch(reused.content[0].text, /filter=kept|Filtered local app/);
  assert.deepEqual(chosen[0][1], ['Reuse tab 2', 'Reuse tab 6', 'Open a new tab']);
  assert.equal(prompts.length, 0, 'the tab choice is the single site approval');
  await assert.rejects(agent('navigate_page', { url: local }, decline), /Multiple open tabs match.*choose with \/browser pages/);
  await assert.rejects(agent('click', { pageId: 2, uid: 'fixture-trigger' }, decline), /browser-tab-not-granted/);
  const same = await agent('navigate_page', { url: local }, chooser);
  assert.match(same.content[0].text, /Reused tab 6/);
  assert.match(chosen[1][0], /Multiple tabs match.*Which tab/);
  assert.deepEqual(chosen[1][1], chosen[0][1]);
  assert.equal(prompts.length, 0, 'choosing again does not add a site approval prompt');
  const unique = await agent('navigate_page', { url: local + '/?filter=kept' }, decline);
  assert.match(unique.content[0].text, /Reused tab 6/);
  assert.equal(chosen.length, 2, 'only the unique, already approved match skips the picker');
  assert.match((await agent('click', { pageId: 6, uid: 'fixture-filter' }, decline)).content[0].text, /Clicked page 6/);
  await assert.rejects(agent('__local_targets__', { url: local }), /local workflow/);
  for (const action of ['click', 'fill']) {
    await assert.rejects(agent(action, { pageId: 6, uid: '99_1' }, decline),
      /Stale element 99_1 on tab 6.*__find__ once.*Do not reuse/);
  }
  await assert.rejects(agent('click', { pageId: 6, uid: '99_2' }, decline), {
    message: 'Timed out after attempting the action.',
  });
  await assert.rejects(agent('click', { pageId: 6, uid: '99_3' }, decline),
    /did not become interactive.*Check whether the action took effect.*__probe__ centerHit/);

  const [opener, concurrent] = await Promise.all([
    agent('new_page', { url: local }, approve),
    agent('new_page', { url: local + '/same-site' }, approve),
  ]);
  assert.match(opener.content[0].text, /2/);
  assert.ok(concurrent);
  assert.equal(prompts.length, 0, 'an explicit new tab at the approved site does not re-prompt');
  assert.match((await agent('click', { pageId: 2, uid: 'fixture-trigger' }, decline)).content[0].text, /Clicked page 2/);
  assert.match((await agent('click', { pageId: 2, uid: 'fixture-next' }, decline)).content[0].text, /Clicked page 2/);
  await assert.rejects(agent('navigate_page', { pageId: 2, url: 'https://other.example' }, decline), /declined/);
  await assert.rejects(agent('new_page', { url: 'https://other.example' }, decline), /declined/);
  await assert.rejects(agent('new_page', { url: 'http://localhost:4000' }, decline), /declined/);
  let deniedPrompts = 0;
  const countedDenial = { ...context, ui: { ...context.ui, confirm: async () => { deniedPrompts++; return false; } } };
  const evaluation = { pageId: 2, function: '() => null' };
  await assert.rejects(agent('evaluate_script', evaluation, countedDenial), /browser-developer-approval-declined/);
  await assert.rejects(agent('evaluate_script', { ...evaluation, function: '() => true' }, countedDenial), /browser-developer-approval-declined.*\/browser resume/);
  assert.equal(deniedPrompts, 1, 'duplicate denied developer operation does not reprompt');
  await assert.rejects(agent('list_network_requests', { pageId: 2 }, countedDenial), /browser-developer-approval-declined/);
  await assert.rejects(agent('evaluate_script', { ...evaluation, pageId: 1 }, countedDenial), /browser-developer-approval-declined/);
  assert.equal(deniedPrompts, 3, 'different tool and tab are independently approved');
  await command.handler('resume', context);
  let approvedPrompts = 0;
  const countedApproval = { ...context, ui: { ...context.ui, confirm: async () => { approvedPrompts++; return true; } } };
  // The stub evaluates only its fixture functions, so the downstream request may fail.
  for (let i = 0; i < 2; i++) await agent('evaluate_script', evaluation, countedApproval).catch(() => {});
  assert.equal(approvedPrompts, 2, 'resume allows fresh prompts; positive developer grant is never cached');
  let timeoutPrompts = 0;
  const simulatedTimeout = { ...context, ui: { ...context.ui, confirm: async () => { timeoutPrompts++; throw new Error('fixture approval timeout'); } } };
  await assert.rejects(agent('evaluate_script', evaluation, simulatedTimeout), /browser-developer-approval-declined/);
  await assert.rejects(agent('evaluate_script', evaluation, simulatedTimeout), /browser-developer-approval-declined/);
  assert.equal(timeoutPrompts, 1, 'approval timeout does not cause another wait');
  await command.handler('resume', context);
  await assert.rejects(agent('close_page', { pageId: 1 }, decline), /declined/);
  await assert.rejects(agent('navigate_page', { pageId: 2, type: 'back' }, decline), /declined/);
  await assert.rejects(agent('navigate_page', { pageId: 2, type: 'back', url: local }, decline), /declined/);

  await assert.rejects(agent('evaluate_script', { pageId: 1, sourcePath: 'ignored' }), /local workflow/);
  await command.handler('pause', context);
  await assert.rejects(agent('take_snapshot', { pageId: 1 }), /paused/);
  await command.handler('resume', context);
  await assert.rejects(agent('click', { pageId: 2, uid: 'fixture-trigger' }, decline), /declined/);
  await command.handler('grant 2', approve);
  assert.match((await agent('click', { pageId: 2, uid: 'fixture-trigger' }, decline)).content[0].text, /Clicked page 2/);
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
    "import ext from './extensions/chrome-devtools-mcp/runtime.ts'; ext({ registerTool: (d) => console.log(d.defaultActive), registerCommand() {} });"],
  { env: { ...process.env, PI_SUBAGENT_NAME: 'ui-verifier' }, encoding: 'utf8' }).trim();
  assert.equal(out, 'true');
});
