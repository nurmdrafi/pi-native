import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatLabel } from './label.js';

test('labels are uppercase without surrounding whitespace', () => {
  assert.equal(formatLabel('  Example  '), 'EXAMPLE');
});
