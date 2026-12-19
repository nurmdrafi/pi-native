import test from 'node:test';
import assert from 'node:assert/strict';
import { createCache } from './cache.js';

test('expires at the deadline and preserves falsy values', () => {
  let time = 10;
  const cache = createCache(() => time);
  cache.set('a', false, 5);
  assert.equal(cache.get('a'), false);
  time = 15;
  assert.equal(cache.get('a'), undefined);
  cache.set('b', 0, 0);
  assert.equal(cache.get('b'), undefined);
});

test('overwrites both value and deadline', () => {
  let time = 0;
  const cache = createCache(() => time);
  cache.set('a', 'old', 5);
  time = 4;
  cache.set('a', 'new', 10);
  time = 6;
  assert.equal(cache.get('a'), 'new');
  time = 14;
  assert.equal(cache.get('a'), undefined);
});
