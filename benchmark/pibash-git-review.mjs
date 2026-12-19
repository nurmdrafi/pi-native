// Disposable Git fixture: summarize review scope without hiding patch details.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const binary = process.argv[2] ? resolve(process.argv[2])
  : fileURLToPath(new URL('../bin/superbash', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'pi-git-review-'));
const env = { PATH: process.env.PATH, LC_ALL: 'C', TMPDIR: cwd, HOME: cwd,
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

function run(exe, args) {
  const result = spawnSync(exe, args, { cwd, env, encoding: 'utf8', timeout: 8000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout;
}

function preview(args) {
  const row = JSON.parse(run(binary, ['--cwd', cwd, '--timeout', '5',
    '--command', 'git --no-pager diff --no-ext-diff --no-color ' + args]));
  assert.equal(row.ok, true);
  assert.equal(row.exit_code, 0);
  return row.text;
}

try {
  run('git', ['init', '-q']);
  writeFileSync(join(cwd, 'actual fix.js'), 'export const result = "old marker";\n');
  writeFileSync(join(cwd, 'noise.js'), 'export const entries = [];\n');
  run('git', ['add', '--', 'actual fix.js', 'noise.js']);
  run('git', ['-c', 'user.name=Offline Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '-qm', 'fixture baseline']);
  writeFileSync(join(cwd, 'actual fix.js'), 'export const result = "staged marker";\n');
  run('git', ['add', '--', 'actual fix.js']);
  writeFileSync(join(cwd, 'actual fix.js'), 'export const result = "worktree marker";\n');
  writeFileSync(join(cwd, 'noise.js'), Array.from({ length: 120 }, (_, i) =>
    'export const row' + i + ' = "unrelated synthetic change";').join('\n') + '\n');

  const full = preview('');
  const scope = preview('--stat');
  const scoped = preview('-- "actual fix.js"');
  const staged = preview('--cached -- "actual fix.js"');
  assert.match(full, /actual fix\.js/);
  assert.match(full, /noise\.js/);
  assert.match(scope, /actual fix\.js/);
  assert.match(scope, /noise\.js/);
  assert.match(scoped, /-\s*export const result = "staged marker";/);
  assert.match(scoped, /\+\s*export const result = "worktree marker";/);
  assert.match(staged, /-\s*export const result = "old marker";/);
  assert.match(staged, /\+\s*export const result = "staged marker";/);
  assert.doesNotMatch(scoped + staged, /noise\.js|unrelated synthetic change/);
  const bytes = Buffer.byteLength;
  assert.ok(bytes(scope) + bytes(scoped) < bytes(full));
  console.log(JSON.stringify({ fullPreviewBytes: bytes(full), scopeBytes: bytes(scope),
    scopedPatchBytes: bytes(scoped), focusedReviewBytes: bytes(scope) + bytes(scoped),
    quotedPath: true, stagedAndWorktreeSeparated: true }));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
