import test from 'node:test';
import assert from 'node:assert/strict';
import { identity, mapConcurrent } from './index.js';

test('limits concurrency and preserves result order', async () => {
  const items = [3, 1, 2, 0];
  let active = 0, peak = 0;
  const result = await mapConcurrent(items, 2, async (value, index) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return value + index;
  });
  assert.deepEqual(result, [3, 2, 4, 3]);
  assert.equal(peak, 2);
  assert.deepEqual(items, [3, 1, 2, 0]);
  assert.equal(identity(4), 4);
});

test('rejects invalid limits and stops scheduling after failure', async () => {
  for (const limit of [0, -1, 1.5, undefined]) {
    await assert.rejects(mapConcurrent([], limit, () => 0), RangeError);
  }
  assert.deepEqual(await mapConcurrent([], 1, () => 0), []);
  const started = [];
  await assert.rejects(mapConcurrent([1, 2, 3], 1, value => {
    started.push(value);
    throw new Error('failed');
  }), /failed/);
  assert.deepEqual(started, [1]);
});
