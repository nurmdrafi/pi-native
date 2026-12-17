import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const versionPattern = /^\d+\.\d+\.\d+$/;
const categories = new Map([
  ['feat', 'Features'], ['fix', 'Fixes'], ['perf', 'Performance'],
  ['docs', 'Documentation'], ['test', 'Tests'], ['refactor', 'Refactors'],
  ['chore', 'Maintenance'], ['ci', 'CI'], ['build', 'Build'],
]);
const label = (s) => Array.from(s.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()).slice(0, 160).join('');
const git = (...args) => execFileSync('git', args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024,
});

function commit(ref) {
  if (!ref || ref.startsWith('-')) throw new Error('Expected a commit ref');
  try {
    return git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim();
  } catch {
    throw new Error('Could not resolve commit ref: ' + label(ref));
  }
}

function collect(baseRef, headRef, detail, page = '1') {
  const base = commit(baseRef);
  const head = commit(headRef);
  if (!/^[1-9]\d{0,6}$/.test(page)) throw new Error('Page must be a positive integer');
  try {
    git('merge-base', '--is-ancestor', base, head);
  } catch {
    throw new Error('Base must be an ancestor of head; use an explicit release range');
  }

  const raw = git('log', '--no-merges', '-z', '--format=%h%x00%s', base + '..' + head);
  const fields = raw ? raw.slice(0, -1).split('\0') : [];
  const groups = new Map();
  for (let i = 0; i < fields.length; i += 2) {
    const hash = fields[i];
    const subject = label(fields[i + 1]);
    const type = /^([a-z]+)(?:\(.+?\))?!?:/.exec(subject)?.[1];
    const key = categories.has(type) ? type : 'other';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(hash + ' ' + subject);
  }

  const heading = fields.length / 2 + ' non-merge commits | ' + base.slice(0, 12) + '..' + head.slice(0, 12);
  if (!detail) {
    console.log(heading);
    for (const [key, items] of groups) {
      console.log((categories.get(key) ?? 'Other') + ' (' + key + '): ' + items.length);
      for (const item of items.slice(0, 2)) console.log('  ' + item);
    }
    if ([...groups.values()].some((items) => items.length > 2)) {
      console.log('More evidence: release:prep -- detail <base> <head> <group> [page] (20 per page).');
    }
    return;
  }

  const items = groups.get(detail);
  if (!items) throw new Error('No commits in group: ' + label(detail));
  const offset = (+page - 1) * 20;
  if (offset >= items.length) throw new Error('Page outside group');
  const end = Math.min(offset + 20, items.length);
  console.log((categories.get(detail) ?? 'Other') + ' ' + (offset + 1) + '-' + end + ' of ' + items.length + ' | ' + heading);
  for (const item of items.slice(offset, end)) console.log(item);
  if (end < items.length) console.log('Next page: ' + (+page + 1));
}

function verify(version) {
  if (!versionPattern.test(version ?? '')) throw new Error('Expected an explicit x.y.z version');
  const path = join(git('rev-parse', '--show-toplevel').trim(), 'CHANGELOG.md');
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const sections = lines.flatMap((line, i) => {
    const heading = /^## \[([^\]]+)\]/.exec(line);
    return heading ? [{ version: heading[1], line: i }] : [];
  });
  const matches = sections.filter((section) => section.version === version);
  if (matches.length !== 1) throw new Error('CHANGELOG.md must contain exactly one [' + version + '] heading');
  if (sections[0] !== matches[0]) throw new Error('[' + version + '] is not the top release heading used by CI');
  const start = matches[0].line;
  const date = /^## \[.+\] - (\d{2}-\d{2}-\d{4}|\d{4}-\d{2}-\d{2})$/.exec(lines[start]);
  if (!date) throw new Error('CHANGELOG.md:' + (start + 1) + ' needs a release date');
  const end = sections[1]?.line ?? lines.length;
  let bullets = 0;
  let groups = 0;
  let hasBullet = false;
  const seen = new Set();
  for (let i = start + 1; i < end; i++) {
    if (/^### /.test(lines[i])) {
      if (groups && !hasBullet) throw new Error('Empty changelog category before line ' + (i + 1));
      const heading = lines[i].trim();
      if (seen.has(heading)) throw new Error('Duplicate changelog category at line ' + (i + 1));
      seen.add(heading);
      groups++;
      hasBullet = false;
    } else if (/^[-*] \S/.test(lines[i])) {
      if (!groups) throw new Error('Changelog bullet without category at line ' + (i + 1));
      bullets++;
      hasBullet = true;
    }
  }
  if (!groups || !hasBullet) throw new Error('Expected nonempty release categories with bullets');
  console.log('PASS ' + version + ' | ' + bullets + ' entries in ' + groups + ' categories | CHANGELOG.md:' + (start + 1));
}

try {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === 'summary' && args.length >= 1 && args.length <= 2) collect(args[0], args[1] ?? 'HEAD');
  else if (mode === 'detail' && args.length >= 3 && args.length <= 4) collect(...args);
  else if (mode === 'verify' && args.length === 1) verify(args[0]);
  else throw new Error('Usage: release-prep.mjs summary <base> [head] | detail <base> <head> <group> [page] | verify <version>');
} catch (error) {
  console.error('release-prep: ' + label(error.message));
  process.exitCode = 1;
}
