import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../../scripts/release-prep.mjs', import.meta.url));

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'release-prep-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q');
  const commit = (title) => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', title, '--allow-empty');
  commit('base fixture');
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
  return { git, cwd, commit, run, base: git('rev-parse', 'HEAD') };
}

test('collects all counts, caps initial samples and pages one group', (t) => {
  const { git, commit, run, base } = fixture(t);
  for (let n = 1; n <= 21; n++) commit('fix(shell): item ' + n);
  commit('feat: add command');
  const before = git('status', '--porcelain');
  const summary = run('summary', base);
  assert.equal(summary.status, 0, summary.stderr);
  assert.match(summary.stdout, /22 non-merge commits/);
  assert.match(summary.stdout, /Fixes \(fix\): 21/);
  assert.match(summary.stdout, /Features \(feat\): 1/);
  assert.doesNotMatch(summary.stdout, /item 19/);
  const first = run('detail', base, 'HEAD', 'fix');
  assert.match(first.stdout, /Fixes 1-20 of 21/);
  assert.match(first.stdout, /Next page: 2/);
  const second = run('detail', base, 'HEAD', 'fix', '2');
  assert.match(second.stdout, /Fixes 21-21 of 21/);
  assert.match(second.stdout, /item 1\n/);
  assert.doesNotMatch(second.stdout, /add command/);
  assert.equal(git('status', '--porcelain'), before);
});

test('rejects reversed and flag-like ranges', (t) => {
  const { commit, run, base } = fixture(t);
  commit('fix: new content');
  assert.match(run('summary', 'HEAD', base).stderr, /must be an ancestor/);
  assert.match(run('summary', '--all').stderr, /Expected a commit ref/);
});

test('validates the CI heading and the release note shape without writing', (t) => {
  const { cwd, run } = fixture(t);
  const path = join(cwd, 'CHANGELOG.md');
  const section = '## [1.2.0] - 17-12-2026\n\n### Added\n\n- Example\n';
  writeFileSync(path, '# Changelog\n\n' + section);
  assert.match(run('verify', '1.2.0').stdout, /PASS 1\.2\.0 .* 1 entries in 1 categories .* CHANGELOG\.md:3/);
  writeFileSync(path, '## [1.3.0] - 17-12-2026\n\n' + section);
  assert.match(run('verify', '1.2.0').stderr, /not the top release heading/);
  writeFileSync(path, section + '\n' + section);
  assert.match(run('verify', '1.2.0').stderr, /exactly one/);
  writeFileSync(path, section + '\n### Fixed\n');
  assert.match(run('verify', '1.2.0').stderr, /nonempty/);
});
