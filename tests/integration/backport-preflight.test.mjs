import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../../skills/git-backport/scripts/preflight.mjs', import.meta.url));
test('backport preflight detects branch mismatch and candidate overlap without changing checkout', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'pi-backport-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const write = (path, value) => writeFileSync(join(cwd, path), value);
  const commit = message => {
    git('add', '--', '.');
    git('-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
      '-c', 'commit.gpgsign=false', 'commit', '-qm', message);
  };
  git('init', '-qb', 'target');
  write('package.json', JSON.stringify({ dependencies: { next: '13.1.1', react: '18.2.0' }, privateField: 'NEVER_PRINT' }));
  write('feature.js', 'base'); commit('base');
  git('checkout', '-qb', 'source');
  write('package.json', JSON.stringify({ dependencies: { next: '16.4.3', react: '19.3.1' }, privateField: 'NEVER_PRINT' }));
  write('package-lock.json', '{}'); commit('upgrade stack');
  write('feature.js', 'source'); commit('fix feature');
  git('checkout', '-q', 'target');
  write('feature.js', 'target'); commit('target change');
  write('dirty.txt', 'uncommitted');
  const before = [git('rev-parse', 'HEAD'), git('status', '--porcelain')];
  const result = spawnSync(process.execPath, [cli, 'target', 'source'], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Worktree: dirty/);
  assert.match(result.stdout, /next: 13\.1\.1 -> 16\.4\.3/);
  assert.match(result.stdout, /react: 18\.2\.0 -> 19\.3\.1/);
  assert.match(result.stdout, /manifest\+lockfile.*upgrade stack/);
  assert.match(result.stdout, /overlap=1.*fix feature/);
  assert.doesNotMatch(result.stdout, /NEVER_PRINT|uncommitted/);
  assert.deepEqual([git('rev-parse', 'HEAD'), git('status', '--porcelain')], before);
  assert.notEqual(spawnSync(process.execPath, [cli, '--all', 'source'], { cwd }).status, 0);
  const missing = spawnSync(process.execPath, [cli, 'nonexistent', 'source'], { cwd, encoding: 'utf8' });
  assert.notEqual(missing.status, 0);
  assert.equal(missing.stdout, '');
});
