import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('piread is the configured route for browser screenshots', () => {
  const settings = JSON.parse(fs.readFileSync(new URL('../../settings.json', import.meta.url), 'utf8'));
  assert.ok(settings.defaultTools.includes('-read'), 'built-in read should be disabled');
});
