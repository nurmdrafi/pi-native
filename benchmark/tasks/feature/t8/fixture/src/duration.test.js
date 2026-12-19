import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDuration } from './duration.js';
test('durations', () => {
  for (const [text, ms] of [['0ms', 0], ['1.25s', 1250], ['2 min', 120000], ['0.001s', 1]])
    assert.equal(parseDuration(text), ms);
});
test('invalid durations', () => {
  for (const text of ['-1s', '.5s', '1.s', '1e3ms', '0.1ms', '1h', '', null])
    assert.throws(() => parseDuration(text), RangeError);
});
