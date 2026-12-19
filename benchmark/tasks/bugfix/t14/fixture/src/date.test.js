import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDate } from './date.js';
test('UTC date formatting', () => {
  const date = new Date('2024-02-29T23:30:00-05:00');
  const original = date.getTime();
  assert.equal(formatDate(date), '2024-03-01');
  assert.equal(date.getTime(), original);
  assert.equal(formatDate(new Date('0001-01-02T00:00:00Z')), '0001-01-02');
});
test('reject invalid inputs', () => {
  assert.throws(() => formatDate(new Date(NaN)), RangeError);
  assert.throws(() => formatDate('2024-01-01'), TypeError);
  assert.throws(() => formatDate(new Date('+010000-01-01T00:00:00Z')), RangeError);
});
