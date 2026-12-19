import test from 'node:test';
import assert from 'node:assert/strict';
import read from '../../../extensions/piread/index.ts';
import edit from '../../../extensions/piedit/index.ts';
import shell from '../../../extensions/superbash/index.ts';
import fixture from '../../../benchmark/cli-replay/pi-provider.ts';

test('scripted CLI replay calls the currently registered native tools', async () => {
  const names = [];
  const api = { registerTool: tool => names.push(tool.name), on() {} };
  for (const register of [read, edit, shell]) register(api);
  assert.deepEqual(names, ['piread', 'piedit', 'superbash']);
  const oldTask = process.env.PI_CLI_REPLAY_TASK;
  try {
    process.env.PI_CLI_REPLAY_TASK = 'bugfix/t1';
    let provider, guard;
    fixture({ registerProvider: (_name, config) => { provider = config; }, on: (_event, fn) => { guard = fn; } });
    const messages = [];
    for (const name of names) {
      const stream = provider.streamSimple({ provider: 'fixture', api: 'fixture', id: 'local' }, { messages });
      const reply = await stream.result();
      assert.equal(reply.content[0].name, name);
      if (name === 'superbash') assert.equal(guard({ toolName: name, input: { command: 'node --test' } }), undefined);
      messages.push({ role: 'toolResult', toolName: name, isError: false });
    }
    assert.equal(guard({ toolName: 'superbash', input: { command: 'other' } }).block, true);
  } finally {
    if (oldTask === undefined) delete process.env.PI_CLI_REPLAY_TASK;
    else process.env.PI_CLI_REPLAY_TASK = oldTask;
  }
});
