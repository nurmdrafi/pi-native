import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../../benchmark/cli-replay/compare.mjs';

function result(task, arm, bytes = [5, 10, 15]) {
  const tools = arm === 'pi-native-scripted' ? ['piread', 'piedit', 'pibash'] : ['Read', 'Edit', 'Bash'];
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
  assert.deepEqual(order.map(([, arm]) => arm[0]), ['p', 'c', 'c', 'p', 'c', 'p', 'p', 'c']);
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

test('zero reference bytes produce no percentage', () => {
  assert.equal(compare(1, (task, arm) => result(task, arm, [0, 0, 0])).measurements[0].piReductionPercent, null);
});
