import test from 'node:test';
import assert from 'node:assert/strict';
import { oversizedInput, registerInputPreflight } from '../../extensions/operator-ui/input-preflight.ts';

test('large UTF-8 inputs are guarded independently of byte-to-token guesses', () => {
  assert.equal(oversizedInput('hello', 200000), false);
  assert.equal(oversizedInput('x'.repeat(945741), 200000), true);
  assert.equal(oversizedInput('বাংলা'.repeat(10000), 200000), true);
  assert.equal(oversizedInput('x'.repeat(9000), 8000), true);
});
test('opt-in TUI guard restores exact text on cancellation or edit; explicit submit preserves payload', async () => {
  let handler, restored, selected, prompts = 0;
  registerInputPreflight({ on: (name, fn) => { assert.equal(name, 'input'); handler = fn; } });
  const ctx = { mode: 'tui', hasUI: true, isIdle: () => true, model: { contextWindow: 200000 }, ui: {
    select: async (_title, choices) => { prompts++; return choices[selected]; },
    setEditorText: value => { restored = value; }
  }};
  const text = ' a💡'.repeat(200000);
  const event = { source: 'interactive', text };
  assert.deepEqual(await handler(event, ctx), { action: 'handled' });
  assert.equal(restored, text);
  selected = 1;
  assert.deepEqual(await handler(event, ctx), { action: 'continue' });
  for (const variant of [{ streamingBehavior: 'steer' }, { images: [{}] }, { source: 'extension' }]) {
    assert.equal(await handler({ ...event, ...variant }, ctx), undefined);
  }
  assert.equal(await handler(event, { ...ctx, mode: 'rpc' }), undefined);
  assert.equal(await handler({ ...event, text: 'small' }, ctx), undefined);
  assert.equal(prompts, 2);
});
