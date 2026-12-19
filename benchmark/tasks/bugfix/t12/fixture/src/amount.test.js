import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount } from './amount.js';
test('decimal amounts', () => {
  for (const [text, cents] of [['0', 0], ['0001.2', 120], ['0.29', 29], ['12.34', 1234]])
    assert.equal(parseAmount(text), cents);
});
test('invalid amounts', () => {
  for (const text of ['', ' ', '-1', '+1', '1.', '.5', '1.001', '1e2', null, 2])
    assert.throws(() => parseAmount(text), RangeError);
});
