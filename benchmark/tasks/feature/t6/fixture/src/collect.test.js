import test from 'node:test';
import assert from 'node:assert/strict';
import { collectPages } from './collect.js';

test('collects pages in order and forwards the signal', async () => {
  const signal = new AbortController().signal, calls = [];
  const result = await collectPages(async (cursor, options) => {
    calls.push(cursor);
    assert.equal(options.signal, signal);
    return cursor === undefined ? { items: [1], next: 'a' } : { items: [2, 3], next: null };
  }, { signal });
  assert.deepEqual(result, [1, 2, 3]);
  assert.deepEqual(calls, [undefined, 'a']);
});

test('rejects cycles and page limits', async () => {
  let calls = 0;
  await assert.rejects(collectPages(async () => { calls++; return { items: [], next: 'a' }; }), RangeError);
  assert.equal(calls, 2);
  await assert.rejects(collectPages(async () => ({ items: [], next: 'a' }), { maxPages: 1 }), RangeError);
  for (const maxPages of [0, -1, 1.5])
    await assert.rejects(collectPages(async () => ({ items: [], next: null }), { maxPages }), RangeError);
});

test('checks cancellation before fetching and propagates errors', async () => {
  const controller = new AbortController(), reason = new Error('cancelled');
  controller.abort(reason);
  let called = false;
  await assert.rejects(collectPages(async () => { called = true; }, { signal: controller.signal }), error => error === reason);
  assert.equal(called, false);
  const failure = new Error('fetch failed');
  await assert.rejects(collectPages(async () => { throw failure; }), error => error === failure);
});
