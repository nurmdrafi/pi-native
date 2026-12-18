import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './store.js';
import { createReport } from './report.js';

test('revision changes only for real store changes', () => {
  const store = createStore();
  const initial = store.revision();
  store.set('a', 1);
  const changed = store.revision();
  assert.ok(changed > initial);
  store.set('a', 1);
  assert.equal(store.revision(), changed);
  assert.equal(store.delete('missing'), false);
  assert.equal(store.revision(), changed);
  assert.equal(store.delete('a'), true);
  assert.ok(store.revision() > changed);
  const beforeUndefined = store.revision();
  store.set('empty', undefined);
  assert.ok(store.revision() > beforeUndefined);
  const beforeNaN = store.revision();
  store.set('number', NaN);
  assert.ok(store.revision() > beforeNaN);
  const afterNaN = store.revision();
  store.set('number', NaN);
  assert.equal(store.revision(), afterNaN);
});

test('report recomputes after mutations and caches falsy values', () => {
  const store = createStore();
  let calls = 0;
  const report = createReport(store, entries => { calls++; return entries.length; });
  assert.equal(report(), 0);
  assert.equal(report(), 0);
  assert.equal(calls, 1);
  store.set('a', 1);
  assert.equal(report(), 1);
  store.set('a', 1);
  assert.equal(report(), 1);
  assert.equal(calls, 2);
  store.delete('a');
  assert.equal(report(), 0);
  assert.equal(calls, 3);
});
