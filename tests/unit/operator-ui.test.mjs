import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getKeybindings, visibleWidth } from '@earendil-works/pi-tui';
import register from '../../extensions/operator-ui/runtime.ts';
import { showReadOnly } from '../../extensions/operator-ui/read-only.ts';
import { availableCommands, commandArguments, commandRows, findCommands } from '../../extensions/operator-ui/commands.ts';

function createHarness(mode = 'tui', terminal = { rows: 24 }) {
  const handlers = new Map();
  const commands = new Map();
  const states = [];
  const drafts = [];
  const reports = [];
  const renderers = new Map();
  let picker, close;
  const ui = {
    setStatus: (_key, value) => states.push(value),
    notify() {},
    setEditorText: (draft) => drafts.push(draft),
    editor: async (_title, report) => reports.push(report),
    custom: async (factory, options) => new Promise((resolve) => {
      assert.equal(options.overlay ?? false, false, 'picker belongs in the inline editor slot');
      close = resolve;
      const theme = { fg: (_color, value) => value };
      picker = factory({ terminal, requestRender() {} }, theme, getKeybindings(), resolve);
    }),
  };
  const ctx = { mode, hasUI: mode === 'tui', ui };
  register({
    on: (name, handler) => handlers.set(name, handler),
    registerCommand: (name, command) => commands.set(name, command),
    registerEntryRenderer: (type, renderer) => renderers.set(type, renderer),
    getSettings: () => ({ enableSkillCommands: false }),
    getCommands: () => [
      { name: 'browser', source: 'extension' },
      { name: 'worktree', source: 'extension' },
      { name: 'skill:researcher', source: 'skill', description: 'Research records' },
    ],
    registerTool: () => assert.fail('Operator UI registered a model tool'),
    sendMessage: () => assert.fail('Operator UI sent a model message'),
    sendUserMessage: () => assert.fail('Operator UI started a model turn'),
    appendEntry: () => assert.fail('Operator UI wrote to the session'),
  });
  return { handlers, states, drafts, reports, renderers, get picker() { return picker; }, get close() { return close; },
    emit(name, event = {}) { return handlers.get(name)(event, ctx); },
    command(name, args = '') { return commands.get(name).handler(args, ctx); } };
}

test('picker searches descriptions and examples and drafts a command without running it', async () => {
  const h = createHarness();
  assert.equal(typeof h.renderers.get("pi-native-local-workflow"), "function");
  const open = h.command('commands');
  while (!h.picker) await new Promise((resolve) => setImmediate(resolve));
  h.picker.handleInput('mobile evidence');
  assert.match(h.picker.render(100).join('\n'), /browser evidence/);
  h.picker.handleInput('\r');
  await open;
  assert.deepEqual(h.drafts, ['/browser evidence ']);
  assert.deepEqual(commandArguments('worktree')('ad').map((item) => item.value), ['add']);
  assert.deepEqual(findCommands(commandRows([{ name: 'context', description: 'Inspect retained tool output', source: 'extension' }]), 'retained output').map((row) => row.draft), ['/context']);

  const cancelled = h.command('commands', 'research');
  // The prior picker is still assigned until the new UI factory runs.
  const old = h.picker;
  while (h.picker === old) await new Promise((resolve) => setImmediate(resolve));
  assert.match(h.picker.render(100).join('\n'), /No matching commands/);
  h.picker.handleInput('\u001b');
  await cancelled;
  assert.equal(h.drafts.length, 1);
});

test('command picker keeps the selection visible in short and resized terminals', async () => {
  const terminal = { rows: 6 };
  const h = createHarness('tui', terminal);
  const open = h.command('commands', 'browser');
  while (!h.picker) await new Promise((resolve) => setImmediate(resolve));
  const view = h.picker;
  for (let i = 0; i < 5; i++) view.handleInput('\x1b[B');
  const compact = view.render(80);
  const selected = compact.find(line => line.includes('→'));
  assert.ok(selected, 'selected row is visible');
  assert.ok(compact.length <= terminal.rows);
  terminal.rows = 12;
  const expanded = view.render(80);
  assert.equal(expanded.find(line => line.includes('→')), selected);
  view.handleInput('\x1b');
  await open;
});

test('read-only results scroll, wrap, and close without editing or drafting', async () => {
  let view;
  let renders = 0;
  const ui = { custom: async (factory, options) => new Promise((resolve) => {
    assert.equal(options.overlay ?? false, false, 'read-only reports belong in the inline editor slot');
    view = factory({ requestRender() { renders++; }, terminal: { rows: 8 } }, { fg: (_color, value) => value }, getKeybindings(), resolve);
  }) };
  const result = showReadOnly(ui, 'Result', 'line zero\n\u001b[31mline one\u001b[0m\nline two\nline three\nline four\nline five');
  const first = view.render(60);
  assert.match(first.join('\n'), /line zero/);
  assert.doesNotMatch(first.join('\n'), /line five|\u001b/);
  view.handleInput('x');
  assert.deepEqual(view.render(60), first);
  view.handleInput('\u001b[B');
  assert.doesNotMatch(view.render(60).join('\n'), /line zero/);
  assert.deepEqual(view.handleMouse({ type: 'wheel', wheelDelta: 4 }), { handled: true, render: true });
  assert.match(view.render(60).join('\n'), /line five/);
  assert.ok(view.render(10).every((line) => visibleWidth(line) <= 10));
  view.handleInput('\r');
  assert.equal(await result, false);
  assert.ok(renders > 0);
});

test('browser command menu exposes the full supported operator workflows', () => {
  const rows = commandRows([{ name: 'browser', source: 'extension' }]);
  for (const verb of ['on', 'off', 'pages', 'grant', 'pause', 'resume', 'capture', 'pick',
    'note', 'style', 'undo-style', 'record', 'verify', 'evidence']) {
    assert.ok(rows.some((row) => row.draft.trim() === '/browser ' + verb), verb);
  }
});


test('local skill dispatcher follows active opt-in tool state without enabling tools', () => {
  let active = [], enabled = true;
  const pi = { getActiveTools: () => active, getSettings: () => ({ enableSkillCommands: enabled }), getCommands: () => [
    { name: 'browser', source: 'extension' },
    { name: 'skill:browser-tools', source: 'skill' },
    { name: 'skill:researcher', source: 'skill' },
  ] };
  const matches = () => availableCommands(pi).map(row => row.label);
  assert.ok(!matches().includes('/skill:browser-tools'));
  assert.ok(matches().includes('/skill:researcher'));
  active = ['browser'];
  assert.ok(matches().includes('/skill:browser-tools'));
  active = [];
  assert.ok(!matches().includes('/skill:browser-tools'));
  active = ['browser']; enabled = false;
  assert.ok(!matches().some(label => label.startsWith('/skill:')));
});
