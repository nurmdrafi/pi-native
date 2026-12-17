import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { homedir } from 'node:os';
import { auditOptions } from './audit-options.mjs';

const exec = (command, args) => execFileSync(command, args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024,
});

function audit({ days, view, sessions: source, cohort, end = new Date() }) {
  const start = new Date(end.valueOf() - days * 86_400_000);
  if (view === 'edit-recovery') return editRecovery(start, end);
  const script = fileURLToPath(new URL('../pi-usage-audit/audit.py', import.meta.url));
  const dir = source === undefined ? undefined : resolve(source);
  if (dir) {
    let valid = false;
    try { valid = lstatSync(dir).isDirectory(); } catch {}
    if (!valid) throw new Error('Select an existing session directory (not a symlink).');
  }
  if (cohort) {
    const manifest = resolve(homedir(), '.pi/agent/.cache/linux-import-session-paths.json');
    try {
      const stat = lstatSync(manifest);
      if (!stat.isFile() || stat.size > 2 * 1024 * 1024) throw new Error();
    } catch { throw new Error('A local, regular Linux import inventory is required for a cohort audit.'); }
  }
  const data = JSON.parse(exec('python3', ['-B', script, '--start', start.toISOString(),
    '--end', end.toISOString(), '--summary-json', ...(dir ? ['--sessions', dir] : []),
    ...(cohort ? ['--import-cohort', cohort] : [])]));
  const { sessions, turns, usage: total, shellOutput } = data;
  const label = cohort === 'imported' ? 'Recorded Linux imports' : cohort === 'unlisted' ?
    'Sessions not listed as Linux imports' : dir ? 'Selected session directory' : 'Default session directory';
  console.log(label + ' | ' + start.toISOString() + ' to ' + end.toISOString());
  console.log('Last ' + days + ' day(s) | ' + sessions + ' session(s) | ' + turns + ' recorded assistant turn(s)');
  if (view === 'candidates') return candidates(shellOutput, data.waste, data.searchRecovery);
  console.log('Recorded tokens: input ' + total.input + ', output ' + total.output +
    ', cache read ' + total.cacheRead + ', cache write ' + total.cacheWrite);
  for (const name of ['search', 'git diff', 'test', 'build']) {
    const row = shellOutput?.byClass?.[name];
    if (row) console.log(name + ': ' + row.calls + ' calls, ' + row.clipped + ' clipped results, ' + row.bytes + ' result bytes');
  }
  console.log('Historical usage, not a bill or an estimate of workflow savings.');
}


function editRecovery(start, end) {
  const script = fileURLToPath(new URL('../pi-usage-audit/read_edit_recovery.py', import.meta.url));
  const rows = Object.values(JSON.parse(exec('python3', ['-B', script, '--from', start.toISOString(), '--until', end.toISOString()])));
  const total = (key) => rows.reduce((sum, row) => sum + (row[key] ?? 0), 0);
  console.log('Default session directory | ' + start.toISOString() + ' to ' + end.toISOString());
  console.log('Piedit results: ' + total('piedit_results') + ' | missing anchors: ' +
    total('missing_anchors') + ' | ambiguous anchors: ' + total('ambiguous_anchors'));
  console.log('First same-path retry succeeded in ' + total('first_retry_successes') + '/' +
    total('first_same_path_retries') + ' observed retries within five minutes, in the same user turn.');
  console.log('Piread results: ' + total('piread_results') + ' | rejected mixed read modes: ' + total('mixed_reads'));
  console.log('Historical counts only; a successful edit result does not verify the final change.');
}

// Fixed labels and suggestions: session data only supplies numbers, never code or arguments.
const opportunities = [
  ['gitSummary', 'Git summary', 'Compare working-tree requests with review summary; keep commit and range checks separate.'],
  ['gitFocusedPatch', 'Focused Git patch', 'Use review patch for a bounded preview; keep the full diff for final review.'],
  ['searchFiles', 'Search file list', 'Check whether the current search tool already covers bounded file lists.'],
  ['searchMatchedText', 'Search matched text', 'Check for bounded excerpts and preserve line references when requested.'],
];

function candidates(shell = {}, waste = {}, recovery = {}) {
  const rows = opportunities.map(([key, title, suggestion]) =>
    ({ title, suggestion, ...shell.byExplicitMode?.[key] }))
    .filter(({ calls }) => calls >= 2)
    .sort((a, b) => b.calls - a.calls);
  if (!rows.length) console.log('No explicit Git or search command shape repeated at least twice.');
  for (const [name, label] of [['search', 'Search results'], ['git diff', 'Git diff/show results']]) {
    const row = shell.byClass?.[name];
    if (row?.clipped) console.log(label + ': ' + row.clipped + ' clipped across ' + row.calls + ' calls.');
  }
  if ((shell.byClass?.search?.clipped ?? 0) > 0 || recovery.clippedWithReceipt ||
      recovery.compoundSearchLike?.clippedWithReceipt) {
    for (const [label, stats] of [['Simple rg', recovery], ['Compound search-like commands', recovery.compoundSearchLike ?? {}]]) {
      console.log(label + ' recovery: ' + (stats.clippedWithReceipt ?? 0) + ' structured receipts, ' +
        (stats.pagedSearches ?? 0) + ' paged, ' + (stats.rerunSearches ?? 0) + ' exactly rerun.');
    }
    console.log('Recovery counts cover only linked structured receipts, not every clipped result.');
  }
  const large = waste.large_unranged_read?.count ?? 0;
  if (large >= 2) console.log('Large unbounded reads: ' + large + '. Test whether an existing targeted read can replace exploratory reads.');
  for (const { title, suggestion, calls, clipped, bytes } of rows) {
    console.log(title + ': ' + calls + ' calls, ' + (clipped ?? 0) + ' clipped, ' + (bytes ?? 0) + ' result bytes.');
    console.log('  ' + suggestion);
  }
  console.log('Repeated shapes, not identical tasks or measured savings. No workflow created or changed.');
}

try {
  const options = auditOptions(process.argv.slice(2));
  if (!options) throw new Error('Invalid workflow audit arguments.');
  audit(options);
} catch (error) {
  console.error(error.code === 'ENOENT' ? 'Python 3 is required.' :
    error.status ? 'Could not summarize local sessions; check the session source and import inventory.' : error.message);
  process.exitCode = 1;
}
