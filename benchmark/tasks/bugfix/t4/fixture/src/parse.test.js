import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCount } from './parse.js';

test('zero is a valid count', () => assert.equal(parseCount('0'), 0));
test('positive and invalid counts', () => {
  assert.equal(parseCount('12'), 12);
  assert.equal(parseCount('invalid'), -1);
});
