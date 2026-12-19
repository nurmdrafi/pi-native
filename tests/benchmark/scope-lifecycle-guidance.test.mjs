import assert from 'node:assert/strict';
import test from 'node:test';
import guidance from '../../benchmark/scope-lifecycle-guidance.ts';
import superbash from '../../extensions/superbash/index.ts';
import { scopedJavaScriptTests, SCOPE_PLAN_GUIDANCE } from '../../extensions/superbash/scope-cue.ts';

test('scope planning guidance applies to scoped test requests with a shell', () => {
  let handler;
  guidance({ on(name, fn) { assert.equal(name, 'before_agent_start'); handler = fn; } });
  const options = { selectedTools: ['superbash'], toolGuidelines: {} };
  handler({ prompt: 'Run tests. Only modify src/catalog.js.', systemPromptOptions: options });
  assert.match(options.toolGuidelines.superbash[0], /package scripts for writes outside scope/);
  const unscoped = { selectedTools: ['superbash'], toolGuidelines: {} };
  handler({ prompt: 'Run tests.', systemPromptOptions: unscoped });
  assert.deepEqual(unscoped.toolGuidelines, {});
  handler({ prompt: 'Run tests. Only modify src/catalog.py.', systemPromptOptions: unscoped });
  assert.deepEqual(unscoped.toolGuidelines, {});
  const noShell = { selectedTools: [], toolGuidelines: {} };
  handler({ prompt: 'Run tests. Only modify src/catalog.js.', systemPromptOptions: noShell });
  assert.deepEqual(noShell.toolGuidelines, {});
});

test('wrapper adds scope planning only for scoped JavaScript tests', () => {
  assert.equal(scopedJavaScriptTests('Run tests. Only modify src/catalog.js.'), true);
  assert.equal(scopedJavaScriptTests('Run tests. Only modify src/catalog.py.'), false);
  let handler;
  superbash({ registerTool() {}, on(name, fn) { if (name === 'before_agent_start') handler = fn; } });
  const options = { selectedTools: ['superbash'], toolGuidelines: {}, sections: { docs: 'existing' } };
  const event = { messageType: 'user', prompt: 'Run tests. Only modify src/catalog.js.', systemPromptOptions: options };
  handler(event);
  handler(event);
  assert.deepEqual(options.toolGuidelines.superbash, [SCOPE_PLAN_GUIDANCE]);
});
