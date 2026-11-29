import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { prepareProfile } from '../../skills/browser-tools/scripts/browser-profile.js';

function temp(t) {
  const root = mkdtempSync(join(tmpdir(), 'browser-profile-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('profile cleanup treats cache names literally and removes only stale lock entries', (t) => {
  const cache = join(temp(t), 'profile $HOME');
  mkdirSync(cache);
  const data = join(cache, 'Preferences');
  const lock = join(cache, 'SingletonLock');
  writeFileSync(data, 'keep');
  symlinkSync(data, lock);
  prepareProfile(cache);
  assert.equal(existsSync(lock), false);
  assert.equal(readFileSync(data, 'utf8'), 'keep');
});

test('profile cleanup refuses a symlinked cache directory', (t) => {
  const root = temp(t);
  const outside = join(root, 'outside');
  const cache = join(root, 'cache');
  mkdirSync(outside);
  const lock = join(outside, 'SingletonLock');
  writeFileSync(lock, 'keep');
  symlinkSync(outside, cache, 'dir');
  assert.throws(() => prepareProfile(cache), /profile directory/);
  assert.equal(readFileSync(lock, 'utf8'), 'keep');
});
