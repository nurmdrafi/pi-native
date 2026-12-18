import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import register from '../../extensions/session-inspection/runtime.ts';
import { runToFinal } from '../../scripts/pi-exec.mjs';

function harness() {
  const commands = new Map();
  const hooks = new Map();
  const reports = [];
  const notices = [];
  const usage = [];
  const entries = [];
  const entryRenderers = new Map();
  register({
    registerCommand: (name, command) => commands.set(name, command.handler),
    on: (name, handler) => hooks.set(name, handler),
    appendUsage: (entry) => usage.push(entry),
    appendEntry: (customType, data) => entries.push({ customType, data }),
    registerEntryRenderer: (customType, renderer) => entryRenderers.set(customType, renderer),
    registerTool: () => assert.fail('Inspection added a model-facing tool'),
    sendUserMessage: () => assert.fail('Inspection automatically started a model turn'),
  });
  const ui = {
    editor: async () => assert.fail('Inspection reports must stay read-only'),
    custom: async (factory) => {
      const view = factory({ terminal: { rows: 30 } }, { fg: (_style, text) => text }, undefined, () => {});
      reports.push(view.render(500).slice(1, -1).join('\n'));
      view.dispose();
      return false;
    },
    notify: (message) => notices.push(message),
  };
  return { commands, hooks, reports, notices, usage, ui, entries, entryRenderers };
}

test('context counts projected tool output after compaction and context edits', async () => {
  const { commands, entries, entryRenderers, ui } = harness();
  const result = (id, parentId, text) => ({ id, parentId, type: 'message', message: { role: 'toolResult', toolName: 'piread', content: [{ type: 'text', text }] } });
  await commands.get('context')('', {
    ui,
    getContextUsage: () => ({ tokens: 100, contextWindow: 1000 }),
    sessionManager: { getBranch: () => [
      result('old', null, 'discarded'),
      result('keep', 'old', 'replaced'),
      { id: 'compact', parentId: 'keep', type: 'compaction', tokensBefore: 500, firstKeptEntryId: 'keep' },
      result('omit', 'compact', 'omitted'),
      { id: 'edit', parentId: 'omit', type: 'context_edit', targetId: 'keep', replacement: { content: [{ type: 'text', text: 'π' }] } },
      { id: 'delete', parentId: 'edit', type: 'context_edit', targetId: 'omit', replacement: null },
    ] },
  });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].customType, 'context_report');
  assert.ok(entryRenderers.has('context_report'), 'renderer not registered');
  const data = entries[0].data;
  assert.match(data.sections[0].lines[0].text, /100 \/ 1000 estimated/);
  assert.match(data.sections[1].lines[0].text, /piread\s+2 B\s+1 result/);
  assert.equal(data.sections[1].heading, 'Retained tool output (UTF-8 text bytes)');
  assert.equal(data.sections[2].lines[0].text, '2 B');
});

test('context renders an inline report entry like /session', async () => {
  const { commands, entries, entryRenderers } = harness();
  const branch = [{ id: 'r1', parentId: null, type: 'message', message: { role: 'toolResult', toolName: 'superbash', content: [{ type: 'text', text: 'x'.repeat(2048) }] } }];
  await commands.get('context')('', {
    getContextUsage: () => ({ tokens: 100, contextWindow: 1200 }),
    sessionManager: { getBranch: () => branch },
  });
  const renderer = entryRenderers.get('context_report');
  assert.ok(renderer, 'renderer not registered');
  const theme = { fg: (_color, text) => text, bold: (text) => text };
  const component = renderer({ data: entries[0].data }, { expanded: false }, theme);
  assert.ok(component, 'renderer returned no component');
  const rendered = component.render(80).join('\n');
  assert.match(rendered, /Context use/);
  assert.match(rendered, /Tokens:\s+██\u2591+  8% · 100 \/ 1200 estimated/);
  assert.match(rendered, /superbash\s+2\.0 KB\s+1 result/);
  assert.match(rendered, /Retained tool output/);
  assert.match(rendered, /Total:\s+2\.0 KB/);
});

test('worktree checkout leaves the original branch in place and prepares a fork', async (t) => {
  const scratch = await mkdtemp(join(tmpdir(), 'pi-worktree-test-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const cwd = join(scratch, 'repo');
  const target = join(scratch, "worker's checkout");
  await mkdir(cwd);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '--allow-empty', '-qm', 'fixture');
  const { commands, reports, ui } = harness();
  const inputs = ['separate', target];
  const source = join(scratch, 'session.jsonl');
  let forkPrompts = 0;
  const ctx = {
    cwd, hasUI: true,
    ui: { ...ui, input: async () => inputs.shift(), select: async (_title, paths) => paths.find((path) => path.endsWith('checkout')), confirm: async () => { forkPrompts++; return true; } },
    sessionManager: { getSessionFile: () => source },
  };
  await commands.get('worktree')('add', ctx);
  assert.equal(git('branch', '--show-current').trim(), 'main');
  assert.match(git('-C', target, 'branch', '--show-current'), /^separate/);
  await commands.get('worktree')('open', ctx);
  assert.equal(forkPrompts, 0);
  assert.match(reports.at(-1), / && pi$/);
  await writeFile(source, '{"type":"session"}\n');
  await commands.get('worktree')('open', ctx);
  assert.equal(forkPrompts, 1);
  assert.match(reports.at(-1), /worker'\\''s checkout' && pi --fork .*session\.jsonl'/);
});

test('RPC runner waits for settlement, ignores intermediate answers and unsubscribes', async () => {
  let listener;
  let unsubscribed = false;
  const message = (text) => ({ type: 'message_end', message: { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text }] } });
  const client = {
    onEvent: (callback) => { listener = callback; return () => { unsubscribed = true; }; },
    prompt: async () => {
      listener(message('intermediate'));
      listener({ type: 'agent_end' });
      listener(message('final'));
      listener({ type: 'agent_settled', aborted: false });
      return 'started';
    },
  };
  assert.equal(await runToFinal(client, 'prompt', 100), 'final');
  assert.ok(unsubscribed);
  await assert.rejects(runToFinal({ ...client, prompt: async () => 'handled' }, 'prompt', 100), /handled/);
});

test('headless CLI validates output over real Pi RPC with an offline provider', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'pi-exec-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, 'extensions'));
  await writeFile(join(cwd, 'settings.json'), JSON.stringify({ defaultProvider: 'faux', defaultModel: 'faux-test', defaultTools: [] }));
  const mock = join(cwd, 'extensions/mock.ts');
  await writeFile(mock, `
    import { fauxProvider, fauxAssistantMessage } from ${JSON.stringify(import.meta.resolve('@earendil-works/pi-ai'))};
    export default function (pi) {
      const mock = fauxProvider({ provider: 'faux', models: [{ id: 'faux-test' }] });
      mock.setResponses([fauxAssistantMessage(process.env.PI_EXEC_TEST_REPLY)]);
      pi.registerProvider(mock.provider);
    }
  `);
  await writeFile(join(cwd, 'schema.json'), '{"type":"object","required":["ok"],"properties":{"ok":{"type":"boolean"}}}');
  const script = fileURLToPath(new URL('../../scripts/pi-exec.mjs', import.meta.url));
  const exec = (reply) => execFileSync(process.execPath, [script, '--timeout-ms', '5000', '--output-schema', 'schema.json', '--', 'Return a status.'], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: cwd, PI_CODING_AGENT_DIR: cwd, PI_EXEC_TEST_REPLY: reply },
  });
  assert.equal(exec('{"ok":true}'), '{"ok":true}\n');
  assert.throws(() => exec('{"ok":"yes"}'), (error) => error.status === 3 && !error.stdout && /schema validation/.test(error.stderr));
  await writeFile(mock, 'throw new Error("Pi must not start for a malformed schema");');
  await writeFile(join(cwd, 'schema.json'), '{"required":"ok"}');
  assert.throws(() => exec('{"ok":true}'), (error) => error.status === 2 && /required must be array/.test(error.stderr) && !/Pi must not start/.test(error.stderr));
});
