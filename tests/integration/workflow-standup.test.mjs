import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { standupWindow } from '../../scripts/workflows/standup.mjs';

const cli = fileURLToPath(new URL('../../scripts/workflow.mjs', import.meta.url));

test('default window follows the Dhaka workweek and explicit dates skip weekend adjustment', () => {
  for (const [now, first, last] of [
    ['2026-12-17T21:00Z', '2026-12-17', '2026-12-18'], // Friday in Dhaka
    ['2026-12-19T12:00Z', '2026-12-17', '2026-12-19'],
    ['2026-12-20T12:00Z', '2026-12-17', '2026-12-20'],
    ['2026-12-21T12:00Z', '2026-12-20', '2026-12-21'],
  ]) {
    const w = standupWindow(undefined, new Date(now));
    assert.equal(w.since, first + 'T17:00:00+06:00');
    assert.equal(w.until, last + 'T17:00:00+06:00');
  }
  assert.equal(standupWindow('2026-12-19..2026-12-20').start, '2026-12-19');
  assert.throws(() => standupWindow('2026-02-30'), /Invalid calendar/);
  assert.throws(() => standupWindow('2026-12-20..2026-12-19'), /Start date/);
});

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'pi-standup-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, 'Barikoi');
  mkdirSync(root);
  const git = (cwd, args, env = {}) => execFileSync('git', args, {
    cwd, stdio: 'pipe', encoding: 'utf8', env: { ...process.env, HOME: home, ...env },
  });
  const repo = (name, remote) => {
    const dir = join(root, name);
    mkdirSync(dir);
    git(dir, ['init', '-q']);
    git(dir, ['remote', 'add', 'origin', remote]);
    return dir;
  };
  const commit = (cwd, date, author, subject) => git(cwd, ['-c', 'core.hooksPath=/dev/null', '-c',
    'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', subject, '-m', 'body-private-fixture'],
    { GIT_AUTHOR_NAME: author, GIT_AUTHOR_EMAIL: author + '@example.invalid', GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_DATE: date });
  const run = (...args) => spawnSync(process.execPath, [cli, '--agent', 'standup', 'collect', ...args], {
    cwd: home, encoding: 'utf8', env: { ...process.env, HOME: home },
  });
  return { root, git, repo, commit, run };
}

test('explicit and default scope exclude other orgs, authors, dates and commit bodies', (t) => {
  const { git, repo, commit, run } = fixture(t);
  const day = '2026-12-17T';
  const repo1 = repo('one with spaces', 'https://github.com/Barikoi/real-one.git');
  const repo2 = repo('two', 'git@github.com:barikoi/real-two.git');
  const wrong = repo('wrong', 'https://github.com/elsewhere/barikoi');
  const wrongHost = repo('wrong-host', 'https://github.com.example.invalid/barikoi/slug');
  for (const dir of [wrong, wrongHost]) commit(dir, day + '16:30:00+06:00', 'nurmdrafi', 'foreign source');
  commit(repo1, '2026-12-16T16:59:59+06:00', 'nurmdrafi', 'before range');
  commit(repo1, day + '14:30:00+06:00', 'other', 'foreign author');
  commit(repo1, day + '16:59:59+06:00', 'nurmdrafi', 'feature in scope');
  commit(repo1, day + '17:00:01+06:00', 'nurmdrafi', 'after range');
  commit(repo2, day + '13:30:00+06:00', 'nurmdrafi', 'second repo feature');
  const window = '2026-12-16..2026-12-17';
  const before = git(repo1, ['status', '--porcelain', '-b']);
  const only = run(window, '--', repo1, repo1);
  assert.equal(only.status, 0, only.stderr);
  assert.match(only.stdout, /1 eligible repo/);
  assert.match(only.stdout, /\[real-one\] .*feature in scope/);
  assert.doesNotMatch(only.stdout, /second repo|before range|after range|foreign author|body-private/);
  const all = run(window);
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, /2 eligible repo\(s\) \| 2 skipped/);
  assert.match(all.stdout, /\[real-two\] .*second repo feature/);
  assert.doesNotMatch(all.stdout, /foreign source|body-private/);
  assert.equal(run(window, '--').status, 2);
  assert.equal(git(repo1, ['status', '--porcelain', '-b']), before);
});

test('default discovery handles more than 48 directories and includes linked worktrees', (t) => {
  const { root, git, repo, commit, run } = fixture(t);
  const candidates = Array.from({ length: 52 }, (_, i) => join(root, 'misc-' + i));
  for (const dir of candidates) mkdirSync(dir);
  const dir = repo('real', 'https://github.com/barikoi/real.git');
  commit(dir, '2026-12-17T16:00:00+06:00', 'nurmdrafi', 'ordinary checkout');
  const linked = join(root, 'linked');
  git(dir, ['worktree', 'add', '-qb', 'linked', linked]);
  const window = '2026-12-16..2026-12-17';
  const result = run(window);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /2 eligible repo\(s\) \| 52 skipped/);
  assert.equal((result.stdout.match(/ordinary checkout/g) ?? []).length, 1, result.stdout);
  const tooMany = run(window, '--', ...candidates);
  assert.equal(tooMany.status, 2);
  assert.match(tooMany.stderr, /at most 48 explicit repo paths/);
});

test('collector labels clipped output and does not silently present a partial report', (t) => {
  const { repo, commit, run } = fixture(t);
  const dir = repo('big', 'ssh://git@github.com/barikoi/big');
  for (let i = 0; i < 14; i++) {
    commit(dir, '2026-12-17T16:00:00+06:00', 'nurmdrafi', i + ' ' + 'long subject '.repeat(14));
  }
  const result = run('2026-12-16..2026-12-17');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Output limited/);
  assert.ok(Buffer.byteLength(result.stdout) <= 2048);
});
