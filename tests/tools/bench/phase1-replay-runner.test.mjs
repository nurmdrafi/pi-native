import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectMetrics, projectedText } from './phase1-replay-metrics.mjs';
import { replayEnv, strictJsonLines } from './phase1-replay.mjs';

const text = (value) => ({ type: 'text', text: value });
const entry = (role, data) => ({ type: 'message', message: { role, ...data } });
const assistant = (stopReason, content, input = 10) => entry('assistant', {
  stopReason, content, usage: { input, cacheRead: 100, cacheWrite: 2, output: 3 },
  provider: 'openai-codex', model: 'gpt-6-luna',
});
const call = (id, args) => assistant('toolUse', [{ type: 'toolCall', id, name: 'piread', arguments: args }]);
const result = (id, data) => entry('toolResult', { toolCallId: id, toolName: 'piread', ...data });

test('arm environments differ only by the broad trial flag and do not mutate the parent', () => {
  const base = { PI_READ_BROAD_TRIAL: '1', PI_READ_LINE_CAP: '1' };
  const control = replayEnv(base, 0, 'data.txt');
  const { PI_READ_BROAD_TRIAL: flag, ...trial } = replayEnv(base, 1, 'data.txt');
  assert.equal(flag, '1');
  assert.deepEqual(control, trial);
  assert.equal(control.PI_READ_LINE_CAP, undefined);
  assert.equal(base.PI_READ_LINE_CAP, '1');
  assert.equal(base.PI_READ_BROAD_TRIAL, '1');
});

test('JSONL fails closed on unfinished or malformed captures', () => {
  assert.deepEqual(strictJsonLines('{"type":"session"}\n'), [{ type: 'session' }]);
  for (const invalid of ['', '{"type":"session"}', '{}\n{\n']) assert.throws(() => strictJsonLines(invalid));
});

test('Codex projection counts separators, UTF-8 and the empty fallback', () => {
  assert.equal(projectedText([text('é'), text('last')]), 'é\nlast');
  assert.equal(projectedText([text('\ud800')]), '\ufffd');
  assert.equal(projectedText([text(' ')]), '(no tool output)');
  assert.throws(() => projectedText([{ type: 'image' }]));
});

test('session collection preserves both prompts and distinguishes hits, pages and failed reads', () => {
  const metrics = collectMetrics([
    { type: 'session' }, entry('user', {}),
    call('a', { path: 'file.txt' }), result('a', { content: [text('é'), text('x')], details: { broadRead: { nextOffset: 40 } } }),
    assistant('stop', [text('first')]), entry('user', {}),
    call('b', { path: './file.txt', offset: 40 }), result('b', { content: [text('page')] }),
    call('c', { path: 'file.txt', hits: 'needle' }), result('c', { content: [text('Gate reason')], isError: true }),
    assistant('stop', [text('RESULT end')], 12),
  ]);
  assert.equal(metrics.final, 'RESULT end');
  assert.equal(metrics.prompts, 2);
  assert.deepEqual(metrics.models, ['openai-codex/gpt-6-luna']);
  assert.deepEqual(metrics.usage, { calls: 5, input: 52, cacheRead: 500, cacheWrite: 10, output: 15, totalInput: 562, peak: 114 });
  assert.deepEqual(metrics.results.map(({ bytes, lines }) => [bytes, lines]), [[4, 2], [4, 1], [11, 1]]);
  assert.deepEqual(metrics.results.map(({ profile, followUp }) => [profile, followUp]), [
    ['broad', 'first'], ['broad', 'continuation'], ['hits', 'other'],
  ]);
  assert.equal(metrics.results[2].reason, 'Gate reason');
});
