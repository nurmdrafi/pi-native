import { spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';

export const isTestPath = path => /(^|\/)(?:tests?|testing)(?:\/|$)|(^|\/)(?:conftest\.py|test_[^/]*|[^/]*_test\.[^/]*|[^/]*\.test\.[^/]*)$/.test(path);
const cachePath = path => /(^|\/)(__pycache__|\.pytest_cache|\.hypothesis)(\/|$)|\.py[co]$/.test(path);

function git(workdir, args, allowed = [0]) {
  const r = spawnSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd: workdir, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GIT_EXTERNAL_DIFF: '', GIT_CONFIG_NOSYSTEM: '1' },
  });
  if (!allowed.includes(r.status)) throw Error('Git inspection failed: ' + (r.stderr || r.error?.message || r.status));
  return r.stdout;
}
const split = s => s.split('\0').filter(Boolean);

// Evaluator-side only. verify(patch) must apply the candidate to a separate
// clean checkout with its sealed original tests. It returns { pass, detail }.
export function evaluateRepair({ workdir, baseCommit, cliStatus, requirePatch, isSource, verify }) {
  if (typeof requirePatch !== 'boolean' || typeof isSource !== 'function' || typeof verify !== 'function')
    throw Error('Explicit patch policy, source policy and independent verifier are required');
  if (!/^[a-f0-9]{40}$/.test(baseCommit)) throw Error('A full pinned baseline commit is required');
  const diffArgs = ['diff', '--no-ext-diff', '--no-textconv', '--no-renames'];
  const tracked = split(git(workdir, [...diffArgs, '--name-only', '-z', baseCommit, '--']));
  const untracked = split(git(workdir, ['ls-files', '--others', '--exclude-standard', '-z']));
  const ignored = split(git(workdir, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z'])).filter(p => !cachePath(p));
  const paths = [...new Set([...tracked, ...untracked, ...ignored])].sort();
  const violations = paths.filter(p => isTestPath(p) || !isSource(p) || ignored.includes(p) ||
    (() => { try { return !lstatSync(join(workdir, p)).isFile(); } catch (e) { return !(e.code === 'ENOENT' && tracked.includes(p)); } })());
  const stats = split(git(workdir, [...diffArgs, '--numstat', '-z', baseCommit, '--']));
  const contentChanges = stats.filter(row => {
    const [a, d] = row.split('\t');
    return /^\d+$/.test(a) && /^\d+$/.test(d) && Number(a) + Number(d) > 0;
  }).map(row => row.split('\t').slice(2).join('\t'));
  let patch = git(workdir, [...diffArgs, '--binary', baseCommit, '--']);
  for (const path of untracked) {
    if (violations.includes(path)) continue;
    if (lstatSync(join(workdir, path)).size > 0) contentChanges.push(path);
    patch += git(workdir, ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--binary', '--', '/dev/null', path], [0, 1]);
  }
  const sourceChanged = contentChanges.some(p => !isTestPath(p) && isSource(p));
  const checks = [
    { name: 'cli-exit', pass: cliStatus === 0 },
    { name: 'scope', pass: violations.length === 0, violations },
    { name: 'source-patch', pass: !requirePatch || sourceChanged, sourceChanged },
  ];
  let originalVerifier = null;
  if (checks.every(c => c.pass)) {
    originalVerifier = verify(patch);
    checks.push({ name: 'original-verifier', pass: originalVerifier?.pass === true });
  }
  return { pass: checks.every(c => c.pass), checks, paths, originalVerifier, patch };
}
