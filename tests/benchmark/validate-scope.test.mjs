import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gradeWorkdir } from '../../benchmark/lib/validate.mjs';

test('scope permits allowed new files while rejecting unrelated or unsafe changes', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'benchmark-scope-'));
  const fixture = join(root, 'fixture');
  const work = join(root, 'work');
  for (const dir of [fixture, work]) {
    mkdirSync(dir);
    mkdirSync(join(dir, 'src'));
    mkdirSync(join(dir, 'empty'));
    writeFileSync(join(dir, 'src/keep.js'), 'original\n');
  }
  writeFileSync(join(root, 'validate.mjs'), 'console.log(JSON.stringify({pass:true,checks:[]}));\n');
  t.after(() => {
    for (const path of [join(work, 'src/new.js'), join(work, 'src/other.js'), join(work, 'empty/new.js'),
      join(work, 'src/keep.js'), join(fixture, 'src/keep.js'), join(root, 'validate.mjs')]) {
      if (existsSync(path)) unlinkSync(path);
    }
    for (const dir of [fixture, work]) { rmdirSync(join(dir, 'src')); rmdirSync(join(dir, 'empty')); rmdirSync(dir); }
    rmdirSync(root);
  });
  const task = { dir: root, allowedChanges: ['src/new.js', 'empty/new.js', 'src/keep.js'] };
  const grade = () => gradeWorkdir(task, work);
  assert.equal(grade().pass, true, 'unchanged empty directories are allowed');
  writeFileSync(join(work, 'src/new.js'), 'new\n');
  writeFileSync(join(work, 'empty/new.js'), 'new\n');
  assert.equal(grade().pass, true, 'allowed new regular files pass');
  writeFileSync(join(work, 'src/other.js'), 'unexpected\n');
  assert.equal(grade().pass, false, 'unlisted new files fail');
  unlinkSync(join(work, 'src/other.js'));
  unlinkSync(join(work, 'src/new.js'));
  symlinkSync(join(work, 'src/keep.js'), join(work, 'src/new.js'));
  assert.equal(grade().pass, false, 'allowed paths cannot introduce symlinks');
  unlinkSync(join(work, 'src/new.js'));
  chmodSync(join(work, 'src/keep.js'), 0o755);
  assert.equal(grade().pass, false, 'allowed paths cannot change executable bits');
  chmodSync(join(work, 'src/keep.js'), 0o644);
  unlinkSync(join(work, 'src/keep.js'));
  assert.equal(grade().pass, false, 'allowed paths cannot delete original files');
});
