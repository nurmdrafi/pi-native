import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flag, lineCounts, parseRunArgs, replayEnv, strictJsonLines } from './phase2-replay.mjs';
import { budgetFor, classifyFollowUp, collectMetrics } from './phase2-replay-metrics.mjs';
import { cases } from './phase2-replay-plan.mjs';

const text = (value) => ({ type: 'text', text: value });
const entry = (role, data) => ({ type: 'message', message: { role, ...data } });
const assistant = (stopReason, content, input = 10) => entry('assistant', {
  stopReason, content, usage: { input, cacheRead: 100, cacheWrite: 0, output: 3 },
  provider: 'openai-codex', model: 'gpt-6-luna',
});
const call = (id, name, args) => assistant('toolUse', [{ type: 'toolCall', id, name, arguments: args }]);
const result = (id, toolName, content, extra = {}) => entry('toolResult', { toolCallId: id, toolName, content, ...extra });

test('arm environments differ only by the final budget flag, keep Phase 1 off, and do not mutate the parent', () => {
  const base = { PI_READ_BROAD_TRIAL: '1', PI_FINAL_TOOL_BUDGET: '1', PI_READ_LINE_CAP: '1' };
  const control = replayEnv(base, 0, 'data.txt');
  const { PI_FINAL_TOOL_BUDGET: trialFlag, ...trial } = replayEnv(base, 1, 'data.txt');
  const { PI_FINAL_TOOL_BUDGET: controlFlag, ...controlRest } = control;
  assert.equal(flag, 'PI_FINAL_TOOL_BUDGET');
  assert.equal(trialFlag, '1');
  assert.equal(controlFlag, undefined);
  assert.deepEqual(controlRest, trial);
  assert.equal(control.PI_FINAL_TOOL_BUDGET, undefined);
  assert.equal(trial.PI_READ_BROAD_TRIAL, undefined);
  assert.equal(trial.PI_READ_LINE_CAP, undefined);
  assert.equal(base.PI_FINAL_TOOL_BUDGET, '1');
  assert.equal(base.PI_READ_BROAD_TRIAL, '1');
  assert.deepEqual(lineCounts(cases[0]), { [Object.keys(cases[0].files)[0]]: 420 });
});

test('budgets mirror the gate bounds per tool and profile', () => {
  assert.deepEqual(budgetFor({ tool: 'pibash' }), { bytes: 2048, lines: 40 });
  assert.deepEqual(budgetFor({ tool: 'superbash' }), { bytes: 2048, lines: 40 });
  assert.deepEqual(budgetFor({ tool: 'piread', broadMetadata: true }), { bytes: 2048, lines: 40 });
  assert.deepEqual(budgetFor({ tool: 'piread' }), { bytes: 8192, lines: 300 });
  assert.equal(budgetFor({ tool: 'piedit' }), undefined);
});

test('collection reports overruns, dropped-or-admitted notices, certification, follow-ups and blocks by cause', () => {
  const full = 'x'.repeat(4090) + '\n' + 'x'.repeat(4090); // 8,181 B on two lines: just under the read budget
  const note = "\nToken Economy (Re-read): 100% of the 2 lines just read from 'a.txt' were already in context — act on them or aim the next window at unread lines.";
  const block = 'Anchor Guard (Unread): standby_workers=2 at line 210';
  const noteBytes = Buffer.byteLength(note);
  const metrics = collectMetrics([
    { type: 'session' }, entry('user', {}),
    call('a', 'piread', { path: 'a.txt' }),
    result('a', 'piread', [text('1:entry_001 a\n2:entry_002 b')], { details: { finalRead: { windows: [[1, 2]], complete: true } } }),
    call('b', 'piread', { path: 'a.txt', offset: 3, limit: 2 }),
    result('b', 'piread', [text(full)], { details: { finalRead: { windows: [[3, 4]], complete: false } } }),
    call('c', 'piread', { path: 'a.txt', offset: 3, limit: 2 }),
    result('c', 'piread', [text(full + note)]),
    call('d', 'piedit', { path: 'a.txt', edits: [] }),
    result('d', 'piedit', [text(block)], { isError: true }),
    assistant('stop', [text('RESULT end')], 12),
  ], { lineCounts: { 'a.txt': 10 } });
  assert.deepEqual(metrics.results.map(({ bytes, lines }) => [bytes, lines]), [[27, 2], [8181, 2], [8181 + noteBytes, 3], [Buffer.byteLength(block), 1]]);
  assert.deepEqual(metrics.results.map(({ overrun }) => overrun), [null, null, { bytes: 8181 + noteBytes - 8192, lines: 0 }, undefined]);
  assert.deepEqual(metrics.results.map(({ certified }) => certified), [true, true, false, undefined]);
  assert.deepEqual(metrics.results.map(({ followUp }) => followUp), ['first', 'continuation', 're-read', undefined]);
  assert.deepEqual(metrics.results[2].notices, ['Token Economy (Re-read)']);
  assert.deepEqual(metrics.results[0].shown, [1, 2]);
  assert.deepEqual(metrics.results[1].shown, [3, 4]);
  assert.deepEqual(metrics.budget, {
    results: 3, overruns: 1, overrunBytes: 8181 + noteBytes - 8192, notices: 1,
    byTool: { piread: { results: 3, bytes: 27 + 8181 + 8181 + noteBytes, overruns: 1 } },
  });
  assert.deepEqual(metrics.followUps, { first: 1, continuation: 1, 're-read': 1, other: 0 });
  assert.deepEqual(metrics.blocks, { 'Anchor Guard (Unread)': 1 });
  assert.equal(metrics.usage.totalInput, 552);
});

test('follow-up classification derives omitted spans from native metadata when no certification exists', () => {
  const state = new Map();
  const args = { path: 'f' };
  const details = { compaction: { omissions: [{ startLine: 65, endLine: 368 }] } };
  const shown = Array.from({ length: 420 }, (_, i) => i + 1).filter((n) => n < 65 || n > 368);
  assert.equal(classifyFollowUp(state, 'f', args, shown, 420), 'first');
  assert.equal(classifyFollowUp(state, 'f', { path: 'f', offset: 65, limit: 50 }, Array.from({ length: 50 }, (_, i) => 65 + i), 420), 'continuation');
  assert.equal(classifyFollowUp(state, 'f', { path: 'f', offset: 1 }, shown, 420), 're-read');
  assert.equal(classifyFollowUp(state, 'f', { path: 'f', offset: 400, limit: 10 }, [], 420), 'other');
  void details;
});

test('JSONL framing is the shared Phase 1 helper', () => {
  assert.deepEqual(strictJsonLines('{"type":"session"}\n'), [{ type: 'session' }]);
  assert.throws(() => strictJsonLines('{"type":"session"}'));
});

test('run arguments default to the full schedule; a rerun names tasks and more than two pairs per task', () => {
  assert.deepEqual(parseRunArgs(['--preflight']), { mode: 'preflight' });
  assert.deepEqual(parseRunArgs(['--smoke']), { mode: 'smoke' });
  assert.deepEqual(parseRunArgs(['--run']), { mode: 'run' });
  assert.deepEqual(parseRunArgs(['--run', '--pairs=5', '--only=discovery,resume-edit']), { mode: 'run', ids: ['discovery', 'resume-edit'], pairs: 5 });
  for (const argv of [[], ['--bogus'], ['--run', '--extra'], ['--run', '--only=discovery'], ['--run', '--pairs=5'],
    ['--run', '--only=nope', '--pairs=5'], ['--run', '--only=discovery,discovery', '--pairs=5'],
    ['--run', '--only=discovery', '--pairs=2'], ['--run', '--only=discovery', '--pairs=x'],
    ['--smoke', '--only=discovery', '--pairs=5'], ['--preflight', '--only=discovery', '--pairs=5']]) {
    assert.throws(() => parseRunArgs(argv), /Usage|unknown task|--only|--pairs/, JSON.stringify(argv));
  }
});
