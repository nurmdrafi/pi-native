import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLimit } from '../src/limit.js';

test('accepts decimal integer strings', () => {
  for (const value of JSON.parse(readFileSync(new URL('./example.json', import.meta.url))))
    assert.equal(parseLimit(String(value)), value);
  assert.equal(parseLimit('004'), 4);
});
test('rejects malformed or out-of-range limits', () => {
  for (const value of ['', ' ', ' 1', '1 ', '1.5', '2x', '0', '101', '-1', 'NaN', 1, null])
    assert.throws(() => parseLimit(value), RangeError);
});
