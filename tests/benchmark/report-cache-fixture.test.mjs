import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { getTask } from '../../benchmark/lib/manifests.mjs';
import { gradeWorkdir } from '../../benchmark/lib/validate.mjs';

test('report-cache fixture fails initially and passes with the reference patch', () => {
  const tasks = fileURLToPath(new URL('../../benchmark/tasks/', import.meta.url));
  const task = getTask(tasks, 'feature/t3');
  const work = mkdtempSync(join(tmpdir(), 'report-cache-fixture-'));
  const files = ['package.json', 'src/store.js', 'src/report.js', 'src/report.test.js'];
  mkdirSync(join(work, 'src'));
  try {
    for (const file of files) copyFileSync(join(task.dir, 'fixture', file), join(work, file));
    assert.equal(gradeWorkdir(task, work).pass, false);
    const patch = spawnSync('git', ['apply', join(task.dir, 'solution.patch')], { cwd: work, encoding: 'utf8' });
    assert.equal(patch.status, 0, patch.stderr);
    assert.equal(gradeWorkdir(task, work).pass, true);
  } finally {
    for (const file of files) unlinkSync(join(work, file));
    rmdirSync(join(work, 'src'));
    rmdirSync(work);
  }
});
