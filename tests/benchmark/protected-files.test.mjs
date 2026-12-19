import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { snapshotProtectedFiles, protectedFileEvidence } from '../../benchmark/lib/protected-files.mjs';

test('detects restored protected files while allowing source edits', () => {
  const root = mkdtempSync(join(tmpdir(), 'protected-files-'));
  const fixture = join(root, 'fixture'), work = join(root, 'work');
  for (const dir of [fixture, work]) {
    mkdirSync(dir);
    writeFileSync(join(dir, 'source.js'), 'original');
    writeFileSync(join(dir, 'source.test.js'), 'test');
  }
  try {
    const snapshot = snapshotProtectedFiles(fixture, work, ['source.js']);
    writeFileSync(join(work, 'source.js'), 'edited');
    assert.equal(protectedFileEvidence(snapshot, work).pass, true);
    writeFileSync(join(work, 'source.test.js'), 'temporary');
    writeFileSync(join(work, 'source.test.js'), 'test');
    assert.equal(protectedFileEvidence(snapshot, work).pass, false);
  } finally {
    for (const dir of [fixture, work]) {
      unlinkSync(join(dir, 'source.js'));
      unlinkSync(join(dir, 'source.test.js'));
      rmdirSync(dir);
    }
    rmdirSync(root);
  }
});
