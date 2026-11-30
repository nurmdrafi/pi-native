import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('built-in read remains available for browser screenshots', () => {
  const settings = JSON.parse(fs.readFileSync(new URL('../../settings.json', import.meta.url), 'utf8'));
  assert.ok(!settings.defaultTools.includes('-read'), 'read is needed to view browser screenshots');
});
