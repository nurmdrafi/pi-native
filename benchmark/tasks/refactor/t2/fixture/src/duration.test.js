import test from 'node:test';
import assert from 'node:assert/strict';
import { toSeconds } from './seconds.js';
import { toMillis } from './millis.js';

test('converts valid durations', () => {
  assert.equal(toSeconds(1250), 1.25);
  assert.equal(toMillis(1.25), 1250);
  assert.equal(toSeconds(0), 0);
  assert.equal(toMillis(0), 0);
});

test('rejects invalid durations consistently', () => {
  for (const value of [-1, NaN, Infinity, '1', null, undefined]) {
    for (const convert of [toSeconds, toMillis]) {
      assert.throws(() => convert(value), { name: 'RangeError', message: 'Invalid duration' });
    }
  }
});
