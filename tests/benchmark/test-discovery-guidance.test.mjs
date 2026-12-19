import assert from 'node:assert/strict';
import test from 'node:test';
import guidance from '../../benchmark/test-discovery-guidance.ts';

test('discovery experiment replaces only the edit workflow rule', () => {
  let handler;
  guidance({ on(name, fn) { assert.equal(name, 'before_agent_start'); handler = fn; } });
  const rules = ['Other rule', 'For edits, read relevant source and tests together.'];
  const options = { selectedTools: ['superbash'], toolGuidelines: { superbash: rules } };
  handler({ systemPromptOptions: options });
  assert.equal(rules[0], 'Other rule');
  assert.match(rules[1], /rg --files -g '\*test\*' -g '\*spec\*'/);
  const absent = { selectedTools: [], toolGuidelines: {} };
  handler({ systemPromptOptions: absent });
  assert.deepEqual(absent.toolGuidelines, {});
});
