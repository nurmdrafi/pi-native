import { execFileSync } from 'node:child_process';
import { readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const maxExplicitRepos = 48;
const rowLimit = 36;
const displayBytes = 1800;
const remotePattern = /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)barikoi\/([a-z0-9_.-]+)$/i;

function day(date) {
  if (!datePattern.test(date)) throw new Error('Expected YYYY-MM-DD.');
  const time = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(+time) || time.toISOString().slice(0, 10) !== date) throw new Error('Invalid calendar date.');
  return time;
}

export function standupWindow(override, now = new Date()) {
  const today = new Date(+now + 6 * 3_600_000).toISOString().slice(0, 10);
  let start;
  let end = today;
  if (override) {
    const parts = override.split('..');
    if (parts.length > 2 || parts.some((part) => !part)) throw new Error('Use YYYY-MM-DD or YYYY-MM-DD..YYYY-MM-DD.');
    [start, end = today] = parts;
  } else {
    const previous = day(today);
    do previous.setUTCDate(previous.getUTCDate() - 1);
    while ([5, 6].includes(previous.getUTCDay()));
    start = previous.toISOString().slice(0, 10);
  }
  if (day(start) > day(end)) throw new Error('Start date is after the end date.');
  return { start, end, since: start + 'T17:00:00+06:00', until: end + 'T17:00:00+06:00' };
}

function git(cwd, ...args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  return execFileSync('git', ['--no-pager', '--no-optional-locks', '--no-replace-objects',
    '-c', 'core.fsmonitor=false', ...args], { cwd, env: { ...env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 1500, maxBuffer: 256 * 1024 }).trimEnd();
}

function children(root) {
  try {
    return readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory())
      .map((entry) => join(root, entry.name)).sort();
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('No ~/Barikoi directory. Supply explicit repo paths.');
    throw error;
  }
}

function collect(args) {
  const sep = args.indexOf('--');
  const scope = sep < 0 ? args : args.slice(0, sep);
  const paths = sep < 0 ? [] : args.slice(sep + 1);
  if (scope.length > 1 || (sep >= 0 && !paths.length)) throw new Error('Usage: standup collect [WINDOW] [-- REPO ...].');
  const window = standupWindow(scope[0]);
  const candidates = paths.length ? paths.map((path) => resolve(path)) : children(join(homedir(), 'Barikoi'));
  if (paths.length > maxExplicitRepos) throw new Error(`Supply at most ${maxExplicitRepos} explicit repo paths.`);
  let skipped = 0;
  let incomplete = 0;
  let eligible = 0;
  let clipped = false;
  let bytes = 0;
  const shown = [];
  const seen = new Set();
  const seenCommits = new Set();
  for (const candidate of candidates) {
    let repo, origin, slug;
    try {
      repo = realpathSync(candidate);
      if (seen.has(repo)) continue;
      seen.add(repo);
      if (!paths.length) {
        try {
          // A linked worktree has a .git file, not a directory.
          const marker = statSync(join(repo, '.git'));
          if (!marker.isDirectory() && !marker.isFile()) { skipped++; continue; }
        } catch (error) {
          if (error.code === 'ENOENT') { skipped++; continue; }
          throw error;
        }
      }
      if (realpathSync(git(repo, 'rev-parse', '--show-toplevel')) !== repo) { skipped++; continue; }
      origin = remotePattern.exec(git(repo, 'remote', 'get-url', 'origin'));
      slug = origin?.[1].replace(/\.git$/i, '');
      if (!slug || slug === '.' || slug === '..') { skipped++; continue; }
    } catch (error) {
      if (error.status === 128 || error.status === 2 || error.code === 'ENOENT' && error.path !== 'git') skipped++;
      else incomplete++;
      continue;
    }
    eligible++;
    try {
      const subjects = git(repo, 'log', '--all', '--no-notes', '--no-color', '--no-show-signature',
        '--author=nurmdrafi', '--since-as-filter=' + window.since, '--until=' + window.until,
        '--max-count=' + (rowLimit + 1), '--format=%H%x09%h %s');
      const entries = subjects.split('\n').filter(Boolean);
      if (entries.length > rowLimit) clipped = true;
      for (const entry of entries) {
        const separator = entry.indexOf('\t');
        const key = slug.toLowerCase() + ':' + entry.slice(0, separator);
        if (seenCommits.has(key)) continue;
        seenCommits.add(key);
        const subject = entry.slice(separator + 1);
        const clean = subject.replace(/[\p{Cc}\p{Cf}]/gu, ' ');
        const row = '[' + slug + '] ' + Array.from(clean).slice(0, 160).join('');
        const size = Buffer.byteLength(row) + 1;
        if (shown.length >= rowLimit || bytes + size > displayBytes) { clipped = true; break; }
        if (Array.from(clean).length > 160) clipped = true;
        shown.push(row);
        bytes += size;
      }
    } catch {
      incomplete++;
    }
  }
  console.log(window.start + ' to ' + window.end + ' at 17:00 Dhaka | ' + eligible + ' eligible repo(s) | ' + skipped + ' skipped');
  if (shown.length) console.log(shown.join('\n'));
  else console.log('No matching commit subjects collected.');
  if (clipped) console.log('Output limited. Narrow the date window or pass fewer repo paths.');
  if (incomplete) {
    console.log(incomplete + ' Git check(s) incomplete. Do not treat this as complete standup evidence.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { collect(process.argv.slice(2)); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
