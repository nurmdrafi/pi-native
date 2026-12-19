import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSize } from './size.js';
test('valid sizes', () => {
  for (const [text, bytes] of [['0B', 0], [' 1.5 KB ', 1500], ['2KiB', 2048], ['1MiB', 1048576], ['2MB', 2000000]])
    assert.equal(parseSize(text), bytes);
});
test('invalid sizes', () => {
  for (const text of ['', '1', '-1B', '+2B', '.5KB', '1.B', '1e3B', '2kb', '0.1B', '9007199254740992B', null, 2])
    assert.throws(() => parseSize(text), RangeError);
});
