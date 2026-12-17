import { spawnSync } from 'node:child_process';
import { validPatch } from './patch-input.mjs';

// Report line ranges, not source. If the requested scope exceeds the local
// scan budget, return no partial evidence that could be mistaken for complete.
const [scope, path, ...extra] = process.argv.slice(2);
if (extra.length || !validPatch(scope, path)) {
  console.error('Usage: node scripts/workflows/review/hunks.mjs staged|unstaged FILE');
  process.exit(2);
}
const result = spawnSync('git', [
  '--no-pager', '--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false',
  'diff', '--unified=0', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '--relative',
  '--submodule=short', '--ignore-submodules=none', ...(scope === 'staged' ? ['--cached'] : []), '--', path,
], {
  encoding: 'utf8', timeout: 8000, maxBuffer: 8 * 1024 * 1024,
  env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
});
if (result.status !== 0 || result.error) {
  console.error('INCOMPLETE hunk scan. Git could not produce the scoped diff within the local limits.');
  process.exit(1);
}
const files = [...result.stdout.matchAll(/^diff --git /gm)].length;
if (files > 1) {
  console.error('Expected one changed file. Select a file, not a directory.');
  process.exit(2);
}
const ranges = [];
let count = 0;
for (const [, before, removed = '1', after, added = '1'] of result.stdout.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
  if (++count <= 12) ranges.push('old ' + before + ' (' + removed + ' lines), new ' + after + ' (' + added + ' lines)');
}
const output = [scope + ' ' + JSON.stringify(path) + ': ' + count + ' text hunks', ...ranges];
if (count > 12) output.push('Showing 12 of ' + count + ' hunks; use the full scoped diff for review.');
else if (files && !count) output.push('The patch has no text hunks (for example, binary or mode-only changes).');
else if (!files) output.push('No tracked patch in this scope.');
console.log(output.join('\n'));
