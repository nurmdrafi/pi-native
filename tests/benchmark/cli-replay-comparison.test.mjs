import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replayTasks } from '../../benchmark/cli-replay/fixtures.mjs';
import { compare } from '../../benchmark/cli-replay/compare.mjs';

function result(task, arm, bytes = [5, 10, 15]) {
  const tools = arm === 'pi-native-scripted' ? ['superbash', 'superbash', 'superbash'] : ['Read', 'Edit', 'Bash'];
  return { model: 'scripted, no inference', grade: { task, arm, pass: true,
    checks: ['fixture-file-scope', 'tests-green', 'tests-unmodified'].map(name => ({ name, pass: true })) },
  toolText: tools.map((tool, i) => ({ tool, bytes: bytes[i] })) };
}

test('alternates first arm across runs and fixtures with the paired median', () => {
  const order = [];
  const report = compare(2, (task, arm) => {
    order.push([task, arm]);
    return result(task, arm, arm === 'pi-native-scripted' ? [3, 5, 12] : [5, 10, 15]);
  });
  assert.deepEqual(order.map(([, arm]) => arm[0]), ['p', 'c', 'c', 'p', 'c', 'p', 'p', 'c', 'p', 'c', 'c', 'p']);
  assert.equal(report.runsPerTaskPerArm, 2);
  assert.ok(report.measurements.every(row => row.pi.passed === 2 && row.piReductionPercent === 33.3));
});

test('does not report a win after a failed grade or tool result mismatch', () => {
  assert.throws(() => compare(1, (task, arm) => {
    const row = result(task, arm);
    row.grade.pass = false;
    return row;
  }), /false/);
  assert.throws(() => compare(1, (task, arm) => {
    const row = result(task, arm);
    row.toolText.pop();
    return row;
  }), /tool sequence/);
  assert.throws(() => compare(1, (task, arm) => {
    const row = result(task, arm);
    row.grade.checks[0].name = 'some-other-check';
    return row;
  }), /grader checks/);
  assert.throws(() => compare(0, result), /runs must/);
});

test('keeps process and provider timings separate and rejects invalid chronology', () => {
  const timed = (task, arm) => ({
    ...result(task, arm), processMs: 100, milestonesMs: [20, 25, 31, 90],
  });
  const { pi } = compare(1, timed).measurements[0];
  assert.deepEqual(pi.processWall, {
    medianMs: 100, maxMs: 100, samplesMs: [100],
    medianMilestonesMs: [20, 25, 31, 90], samplesMilestonesMs: [[20, 25, 31, 90]],
  });
  assert.throws(() => compare(1, (task, arm) => ({
    ...timed(task, arm), milestonesMs: [20, 25, 24, 90],
  })), /milestone order/);
});

test('zero reference bytes produce no percentage', () => {
  assert.equal(compare(1, (task, arm) => result(task, arm, [0, 0, 0])).measurements[0].piReductionPercent, null);
});


test('bounded read contains each unique scripted anchor and omits unrelated context', () => {
  const { path, range, edits } = replayTasks['bugfix/t3'];
  const original = readFileSync(new URL(`../../benchmark/tasks/bugfix/t3/fixture/${path}`, import.meta.url), 'utf8');
  const lines = original.split('\n');
  const window = lines.slice(range.offset - 1, range.offset - 1 + range.limit).join('\n');
  assert.ok(range.offset > 1 && range.offset + range.limit - 1 < lines.length);
  assert.doesNotMatch(window, /presetMinutes|const windows/);
  for (const { oldText, newText } of edits) {
    assert.equal(original.split(oldText).length, 2, 'anchor must be unique in the whole file');
    assert.equal(window.split(oldText).length, 2, 'every edit anchor must be visible in the bounded read');
    assert.ok(!window.includes(newText), 'fixture starts unpatched');
  }
});
