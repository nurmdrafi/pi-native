import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getKeybindings } from '@earendil-works/pi-tui';
import register from '../../extensions/operator-ui/index.ts';
import { commandArguments, commandRows, findCommands } from '../../extensions/operator-ui/commands.ts';

function createHarness(mode = 'tui') {
  const handlers = new Map();
  const commands = new Map();
  const states = [];
  const drafts = [];
  const reports = [];
  let picker, close;
  const ui = {
    setStatus: (_key, value) => states.push(value),
    notify() {},
    setEditorText: (draft) => drafts.push(draft),
    editor: async (_title, report) => reports.push(report),
    custom: async (factory) => new Promise((resolve) => {
      close = resolve;
      const theme = { fg: (_color, value) => value };
      picker = factory({ requestRender() {} }, theme, getKeybindings(), resolve);
    }),
  };
  const ctx = { mode, hasUI: mode === 'tui', ui };
  register({
    on: (name, handler) => handlers.set(name, handler),
    registerCommand: (name, command) => commands.set(name, command),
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
  return { handlers, states, drafts, reports, get picker() { return picker; }, get close() { return close; },
    emit(name, event = {}) { return handlers.get(name)(event, ctx); },
    command(name, args = '') { return commands.get(name).handler(args, ctx); } };
}

test('picker searches descriptions and examples and drafts a command without running it', async () => {
  const h = createHarness();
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
