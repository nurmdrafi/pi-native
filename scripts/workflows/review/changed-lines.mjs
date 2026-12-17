import { spawnSync } from 'node:child_process';
import { validPatch } from './patch-input.mjs';

const [scope, path, symbol, ...extra] = process.argv.slice(2);
if (extra.length || !validPatch(scope, path) || !/^[A-Za-z_][A-Za-z_0-9]{0,79}$/.test(symbol ?? '')) {
  console.error('Usage: changed-lines.mjs staged|unstaged FILE SYMBOL');
  process.exit(2);
}
const git = spawnSync('git', [
  '--no-pager', '--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false',
  'diff', '--unified=0', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '--relative',
  '--submodule=short', '--ignore-submodules=none', ...(scope === 'staged' ? ['--cached'] : []), '--', path,
], { encoding: 'utf8', timeout: 8000, maxBuffer: 8 * 1024 * 1024,
  env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' } });
if (git.status !== 0 || git.error) {
  console.error('INCOMPLETE changed-line search; Git could not read the scoped diff within local limits.');
  process.exit(1);
}
const result = [];
const word = new RegExp('(?:^|[^A-Za-z_0-9])' + symbol + '(?=$|[^A-Za-z_0-9])');
let line = 0;
let files = 0;
let clipped = false;
for (const match of git.stdout.matchAll(/^[^\n]+/gm)) {
  const text = match[0];
  if (text.startsWith('diff --git ')) {
    if (++files > 1) { console.error('Expected one changed file.'); process.exit(2); }
    line = 0;
    continue;
  }
  const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
  if (hunk) { line = Number(hunk[1]); continue; }
  if (!line || !text.startsWith('+')) continue;
  const current = line++;
  if (!word.test(text.slice(1))) continue;
  if (result.length >= 12) { clipped = true; continue; }
  const value = text.slice(1);
  if (value.length > 512) clipped = true;
  result.push({ line: current, text: value.slice(0, 512) });
}
console.log(JSON.stringify({ scope, path, symbol, matches: result, clipped }));
