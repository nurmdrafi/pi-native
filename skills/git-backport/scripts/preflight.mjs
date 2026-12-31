import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename } from 'node:path';

const limit = 10;
const git = (...args) => execFileSync('git', [
  '--no-pager', '--no-optional-locks', '-c', 'core.fsmonitor=false', ...args,
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 8000, maxBuffer: 2 * 1024 * 1024 });
const fields = text => text ? text.replace(/\0$/, '').split('\0') : [];
const label = (text, max = 68) => Array.from(String(text).replace(/[\p{Cc}\p{Cf}]/gu, ' ')).slice(0, max).join('');
function ref(value) {
  if (!value || value.startsWith('-')) throw new Error('Expected explicit target and source refs');
  const hash = git('rev-parse', '--verify', '--end-of-options', value + '^{commit}').trim();
  if (!/^[a-f0-9]{40,64}$/.test(hash)) throw new Error('Invalid resolved commit');
  return hash;
}

const tracked = ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'];
const versionKeys = ['next', 'react', 'typescript', 'vite', 'vitest'];
function manifest(commit) {
  const names = fields(git('ls-tree', '-z', '--name-only', commit, '--', ...tracked));
  const lockfiles = names.filter(n => n !== 'package.json');
  if (!names.includes('package.json')) return { values: {}, state: 'missing', lockfiles };
  let p;
  try { p = JSON.parse(git('show', commit + ':package.json')); }
  catch { return { values: {}, state: 'unreadable', lockfiles }; }
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { values: {}, state: 'invalid', lockfiles };
  const versions = Object.fromEntries(versionKeys.map(k => {
    const value = p.dependencies?.[k] ?? p.devDependencies?.[k];
    return [k, typeof value === 'string' ? label(value, 40) : '-'];
  }));
  return {
    values: { packageManager: typeof p.packageManager === 'string' ? label(p.packageManager, 40) : '-',
      node: typeof p.engines?.node === 'string' ? label(p.engines.node, 40) : '-', ...versions },
    state: 'ok', lockfiles,
  };
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 2) throw new Error('Usage: preflight.mjs TARGET SOURCE');
  const [target, source] = args.map(ref);
  const bases = git('merge-base', '--all', target, source).trim().split('\n').filter(Boolean);
  if (bases.length !== 1) throw new Error('No unique merge base; review ancestry manually');
  const base = bases[0];
  const dirty = git('status', '--porcelain=v1', '-z').length > 0;
  const operation = ['CHERRY_PICK_HEAD', 'MERGE_HEAD', 'REVERT_HEAD', 'rebase-apply', 'rebase-merge', 'sequencer']
    .filter(name => existsSync(git('rev-parse', '--git-path', name).trim()));
  console.log(`Target ${target.slice(0, 12)} | source ${source.slice(0, 12)} | base ${base.slice(0, 12)}`);
  console.log(`Worktree: ${dirty ? 'dirty' : 'clean'} | operation: ${operation.join(',') || 'none detected'}`);
  const a = manifest(target), b = manifest(source);
  console.log(`Root package.json: ${a.state} -> ${b.state}; lockfiles: ${a.lockfiles.join(',') || '-'} -> ${b.lockfiles.join(',') || '-'}`);
  if (a.state === 'ok' && b.state === 'ok') {
    const changed = Object.keys(a.values).filter(k => a.values[k] !== b.values[k]);
    for (const k of changed) console.log(`${k}: ${a.values[k]} -> ${b.values[k]}`);
    if (!changed.length) console.log('Selected manifest fields match (not full dependency parity).');
  }
  const targetChanges = new Set(fields(git('diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--name-only', '-z', base, target, '--')));
  const raw = fields(git('log', '--right-only', '--cherry-pick', '--no-merges', '--topo-order', '--max-count=' + (limit + 1),
    '-z', '--format=%H%x00%cI%x00%s', target + '...' + source));
  const commits = [];
  for (let i = 0; i < raw.length; i += 3) commits.push(raw.slice(i, i + 3));
  console.log(`Newest ${Math.min(limit, commits.length)} source-only non-merge patch candidates (oldest first)${commits.length > limit ? '; more omitted' : ''}:`);
  for (const [hash, date, subject] of commits.slice(0, limit).reverse()) {
    if (!/^[a-f0-9]{40,64}$/.test(hash)) throw new Error('Unexpected commit ID');
    const paths = fields(git('diff-tree', '--root', '--no-commit-id', '--no-renames', '--name-only', '-r', '-z', hash, '--'));
    const manifestTouched = paths.some(p => basename(p) === 'package.json');
    const lockTouched = paths.some(p => tracked.slice(1).includes(basename(p)));
    const kind = manifestTouched && lockTouched ? 'manifest+lockfile' : manifestTouched ? 'manifest' : lockTouched ? 'lockfile' : 'other';
    const overlap = paths.filter(p => targetChanges.has(p)).length;
    console.log(`${hash.slice(0, 12)} ${label(date, 10)} ${kind} files=${paths.length} overlap=${overlap} ${label(subject)}`);
  }
  console.log('Manifest/lockfile labels mean paths touched (not dependency changes). Overlap is not a conflict simulation. Review exact range, merges and dependency intent.');
} catch (error) {
  console.error('backport preflight: ' + (error.code || error.status ? 'Git query failed; inspect refs and repository state.' : label(error.message, 140)));
  process.exitCode = 1;
}
