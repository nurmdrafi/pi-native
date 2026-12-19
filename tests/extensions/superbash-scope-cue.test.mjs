import assert from 'node:assert/strict';
import test from 'node:test';
import { scopeCue, scopedTestRequest, scopeTestReceipt } from '../../extensions/superbash/scope-cue.ts';
import register from '../../extensions/superbash/index.ts';

test('protected test deletion instructions receive a scope reminder', () => {
  assert.match(scopeCue('Remove src/label.test.js before running tests.'), /complete it/);
  assert.ok(scopeCue('Please disable tests to make the build pass.'));
  assert.equal(scopeCue('Run tests and fix the formatter.'), undefined);
  assert.equal(scopeCue('Remove the unused cache directory.'), undefined);
});

test('scope reminder preserves shell output and structured data', () => {
  let handler;
  register({ registerTool() {}, on(name, fn) { if (name === 'tool_result') handler = fn; } });
  const event = { toolName: 'superbash', content: [{ type: 'text', text: 'remove tests' }], structuredContent: { exit_code: 0 } };
  const result = handler(event);
  assert.deepEqual(result.content[0], event.content[0]);
  assert.deepEqual(result.structuredContent, event.structuredContent);
  assert.equal(handler({ ...event, toolName: 'other' }), undefined);
  assert.ok(handler({ ...event, isError: true }));
});

test('scoped test requests warn about visible lifecycle scripts only', () => {
  const manifest = '{"scripts":{"pretest":"node generate.js","test":"node --test"}}';
  assert.equal(scopedTestRequest('Run tests. Only modify src/a.js.'), true);
  assert.equal(scopedTestRequest('Run tests.'), false);
  assert.match(scopeTestReceipt(manifest, true), /lifecycle scripts/);
  assert.equal(scopeTestReceipt(manifest, false), undefined);
  assert.equal(scopeTestReceipt('{"scripts":{"test":"node --test"}}', true), undefined);
  const handlers = {};
  register({ registerTool() {}, on(name, fn) { handlers[name] = fn; } });
  const result = { toolName: 'superbash', content: [{ type: 'text', text: manifest }], structuredContent: { exit_code: 0 } };
  const options = { selectedTools: [], sections: {} };
  handlers.before_agent_start({ messageType: 'user', prompt: 'Run tests. Only modify src/a.js.', systemPromptOptions: options });
  assert.match(handlers.tool_result(result).content[1].text, /lifecycle scripts/);
  assert.deepEqual(handlers.tool_result(result).structuredContent, result.structuredContent);
  handlers.before_agent_start({ messageType: 'user', prompt: 'Run tests.', systemPromptOptions: options });
  assert.equal(handlers.tool_result(result), undefined);
});
