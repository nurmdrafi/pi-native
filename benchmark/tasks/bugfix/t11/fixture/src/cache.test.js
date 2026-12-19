import test from 'node:test';
import assert from 'node:assert/strict';
import { createCache } from './cache.js';
test('expiration and replacement', () => {
  let time = 10;
  const cache = createCache({ ttl: 5, now: () => time });
  cache.set('x', 1);
  time = 14;
  assert.equal(cache.get('x'), 1);
  cache.set('x', 2);
  time = 19;
  assert.equal(cache.get('x'), undefined);
  assert.equal(cache.delete('x'), false);
});
test('undefined values and zero ttl', () => {
  const cache = createCache({ ttl: 1, now: () => 0 });
  cache.set('x', undefined);
  assert.equal(cache.has('x'), true);
  assert.equal(cache.delete('x'), true);
  const zero = createCache({ ttl: 0, now: () => 0 });
  zero.set('x', 1);
  assert.equal(zero.has('x'), false);
});
test('invalid TTL', () => {
  for (const ttl of [-1, NaN, Infinity, undefined, '2'])
    assert.throws(() => createCache({ ttl, now: () => 0 }), RangeError);
});
