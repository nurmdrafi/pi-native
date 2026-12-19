import assert from 'node:assert/strict';
import test from 'node:test';
import browser from '../../extensions/chrome-devtools-mcp/index.ts';
import inspection from '../../extensions/session-inspection/index.ts';
import operator from '../../extensions/operator-ui/index.ts';

test('lazy commands provide argument completions before loading their runtimes', async () => {
  const commands = new Map(), events = new Map();
  const pi = { on: (name, fn) => events.set(name, fn), registerCommand: (name, cmd) => commands.set(name, cmd),
    getCommands: () => [...commands.keys()].map(name => ({ name, source: 'extension' })), getSettings: () => ({}) };
  for (const factory of [browser, inspection, operator]) {
    const localEvents = new Map();
    factory({ ...pi, on: (name, fn) => localEvents.set(name, fn) });
    await localEvents.get('session_start')({}, {});
  }
  assert.equal((await commands.get('browser').getArgumentCompletions('pa'))[0].value, 'pages');
  assert.equal((await commands.get('worktree').getArgumentCompletions('ad'))[0].value, 'add');
  assert.ok((await commands.get('commands').getArgumentCompletions('worktree')).some(item => item.value === 'worktree add'));
});
