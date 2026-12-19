import test from 'node:test';
import assert from 'node:assert/strict';
import { findRecord, listPage } from './index.js';

test('pages in ID order with an exclusive cursor', () => {
  const records = [{ id: 'c' }, { id: 'a' }, { id: 'b' }];
  assert.deepEqual(listPage(records, { limit: 2 }), { items: [{ id: 'a' }, { id: 'b' }], next: 'b' });
  assert.deepEqual(listPage(records, { after: 'b', limit: 2 }), { items: [{ id: 'c' }], next: null });
  assert.deepEqual(listPage(records, { after: 'aa', limit: 1 }), { items: [{ id: 'b' }], next: 'b' });
  assert.deepEqual(records.map(r => r.id), ['c', 'a', 'b']);
  assert.equal(findRecord(records, 'a'), records[1]);
});

test('handles empty results and invalid limits', () => {
  assert.deepEqual(listPage([], { limit: 1 }), { items: [], next: null });
  for (const limit of [0, -1, 1.5, undefined]) assert.throws(() => listPage([], { limit }), RangeError);
});
