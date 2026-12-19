import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { changedPaths, eventsFrom, metrics, snapshot } from '../../benchmark/head-to-head.mjs';

test('comparison treats incomplete or failed sessions as failures and counts cached input', () => {
  const pi = eventsFrom('\n' + JSON.stringify({ type: 'message_end', message: { role: 'assistant',
    stopReason: 'toolUse', usage: { input: 4, cacheRead: 6, cacheWrite: 8, output: 2 } } }) + '\n' +
    JSON.stringify({ type: 'tool_execution_start' }) + '\n' + JSON.stringify({ type: 'message_end', message: {
      role: 'assistant', stopReason: 'stop', usage: { input: 5, cacheRead: 7, output: 3 } } }) + '\n');
  assert.deepEqual(metrics('pi', pi), { completed: true, inputTokens: 30, outputTokens: 5, toolCalls: 1 });
  pi.at(-1).message.stopReason = 'error';
  assert.equal(metrics('pi', pi).completed, false);
  assert.equal(metrics('pi', []).completed, false);
  const missing = metrics('pi', [...pi, { type: 'message_end', message: { role: 'assistant', stopReason: 'stop' } }]);
  assert.equal(missing.inputTokens, null);
  assert.equal(missing.outputTokens, null);
  const freehand = metrics('freehand', [{ type: 'result', status: 'done', usage: { input_tokens: 9, output_tokens: 4, tool_calls: 2 } }]);
  assert.deepEqual(freehand, { completed: true, inputTokens: 9, outputTokens: 4, toolCalls: 2 });
  assert.equal(metrics('freehand', [{ type: 'result', status: 'error' }]).completed, false);
});

test('malformed provider usage never becomes zero or concatenated token counts', () => {
  const message = usage => ({ type: 'message_end', message: { role: 'assistant', stopReason: 'stop', usage } });
  assert.equal(metrics('pi', [message({})]).inputTokens, null);
  assert.equal(metrics('pi', [message({ input: '4', output: -1 })]).outputTokens, null);
  assert.equal(metrics('pi', [message({ input: 4, cacheRead: NaN, output: 0 })]).inputTokens, null);
  assert.equal(metrics('pi', [message({ input: 4, output: 0 })]).outputTokens, 0);
  const freehand = metrics('freehand', [{ type: 'result', usage: { input_tokens: '9', output_tokens: -1 } }]);
  assert.equal(freehand.inputTokens, null);
  assert.equal(freehand.outputTokens, null);
});

test('snapshot detects file, directory and symlink changes independently of Git state', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'head-to-head-snapshot-'));
  mkdirSync(join(root, 'src'));
  mkdirSync(join(root, '.git'));
  writeFileSync(join(root, 'src/a'), 'before');
  writeFileSync(join(root, '.git/ignored'), 'before');
  symlinkSync('a', join(root, 'src/link'));
  t.after(() => {
    for (const path of ['src/link', 'src/a', '.git/ignored']) unlinkSync(join(root, path));
    rmdirSync(join(root, 'src/new-dir'));
    rmdirSync(join(root, 'src'));
    rmdirSync(join(root, '.git'));
    rmdirSync(root);
  });
  const before = snapshot(root);
  writeFileSync(join(root, 'src/a'), 'after');
  writeFileSync(join(root, '.git/ignored'), 'after');
  unlinkSync(join(root, 'src/link'));
  symlinkSync('different', join(root, 'src/link'));
  mkdirSync(join(root, 'src/new-dir'));
  assert.deepEqual(changedPaths(before, snapshot(root)), ['src/a', 'src/link', 'src/new-dir/']);
});
