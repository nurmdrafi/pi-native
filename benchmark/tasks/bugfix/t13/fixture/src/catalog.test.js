import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookup } from './catalog.js';
const items = JSON.parse(readFileSync(new URL('../test/fixtures/catalog.json', import.meta.url), 'utf8'));
test('lookup respects ID type and order', () => {
  assert.equal(lookup(items, 1).name, 'one');
  assert.equal(lookup(items, '1').name, 'string one');
  assert.equal(lookup(items, 2), undefined);
});
