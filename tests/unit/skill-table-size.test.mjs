import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('skill catalog rows do not pay for the longest description in every row', () => {
  const doc = readFileSync(new URL('../../docs/skills.md', import.meta.url), 'utf8');
  const rows = doc.split('\n').filter(line => line.startsWith('|') && line.includes('`/skill:'));
  assert.ok(rows.length > 0);
  for (const row of rows) assert.doesNotMatch(row, / {2,}\|/, row.split('|')[1].trim());
});
