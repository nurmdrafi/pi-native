import test from 'node:test';
import assert from 'node:assert/strict';
import shell from '../../../extensions/superbash/index.ts';
import fixture from '../../../benchmark/cli-replay/pi-provider.ts';

test('scripted CLI replay calls the currently registered native tools', async () => {
  const names = [];
  const api = { registerTool: tool => names.push(tool.name), on() {} };
  shell(api);
  assert.deepEqual(names, ['superbash']);
  const oldTask = process.env.PI_CLI_REPLAY_TASK;
  try {
    process.env.PI_CLI_REPLAY_TASK = 'bugfix/t1';
    let provider, guard;
    fixture({ registerProvider: (_name, config) => { provider = config; }, on: (_event, fn) => { guard = fn; } });
    const messages = [];
    for (let i=0;i<3;i++) {
      const name=names[0];
      const stream = provider.streamSimple({ provider: 'fixture', api: 'fixture', id: 'local' }, { messages });
      const reply = await stream.result();
      assert.equal(reply.content[0].name, name);
      assert.equal(guard({ toolName: name, input: reply.content[0].arguments }), undefined);
      if (i===2) assert.equal(reply.content[0].arguments.command, 'node --test');
      messages.push({ role: 'toolResult', toolName: name, isError: false });
    }
    assert.equal(guard({ toolName: 'superbash', input: { command: 'other' } }).block, true);
  } finally {
    if (oldTask === undefined) delete process.env.PI_CLI_REPLAY_TASK;
    else process.env.PI_CLI_REPLAY_TASK = oldTask;
  }
});
