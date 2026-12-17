import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const exec = (command, args) => execFileSync(command, args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024,
});

function review(mode) {
  const records = exec('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', 'status',
    '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames']).split('\0').filter(Boolean);
  const staged = records.filter((entry) => ![' ', '?'].includes(entry[0])).length;
  const unstaged = records.filter((entry) => ![' ', '?'].includes(entry[1])).length;
  const untracked = records.filter((entry) => entry.startsWith('??')).length;
  console.log(records.length + ' changed paths | ' + staged + ' staged | ' + unstaged + ' unstaged | ' + untracked + ' untracked');
  const page = mode === 'summary' ? 0 : Number(mode);
  const start = page ? (page - 1) * 20 : 0;
  const count = page ? 20 : 5;
  if (page && start >= records.length) throw new Error('File page is outside the current changes.');
  for (const record of records.slice(start, start + count)) {
    console.log(JSON.stringify(record.slice(3, 163)) + (record.length > 163 ? '…' : '') + ' [' + record.slice(0, 2) + ']');
  }
  if (start + count < records.length) console.log('More: review files ' + (page ? page + 1 : 1));
}

function audit(days, view) {
  const end = new Date();
  const start = new Date(end.valueOf() - days * 86_400_000);
  const script = fileURLToPath(new URL('pi-usage-audit/audit.py', import.meta.url));
  const data = JSON.parse(exec('python3', ['-B', script, '--start', start.toISOString(),
    '--end', end.toISOString(), '--summary-json']));
  const { sessions, turns, usage: total, shellOutput } = data;
  console.log('Last ' + days + ' day(s) | ' + sessions + ' session(s) | ' + turns + ' recorded assistant turn(s)');
  if (view === 'candidates') return candidates(shellOutput);
  console.log('Recorded tokens: input ' + total.input + ', output ' + total.output +
    ', cache read ' + total.cacheRead + ', cache write ' + total.cacheWrite);
  for (const name of ['search', 'git diff', 'test', 'build']) {
    const row = shellOutput?.byClass?.[name];
    if (row) console.log(name + ': ' + row.calls + ' calls, ' + row.clipped + ' clipped results, ' + row.bytes + ' result bytes');
  }
  console.log('Historical usage, not a bill or an estimate of workflow savings.');
}


// Fixed labels and suggestions: session data only supplies numbers, never code or arguments.
const opportunities = [
  ['gitSummary', 'Git summary', 'Compare working-tree requests with review summary; keep commit and range checks separate.'],
  ['gitFocusedPatch', 'Focused Git patch', 'Consider a bounded path-scoped diff; review summary cannot substitute for a patch.'],
  ['searchFiles', 'Search file list', 'Check whether the current search tool already covers bounded file lists.'],
  ['searchMatchedText', 'Search matched text', 'Check for bounded excerpts and preserve line references when requested.'],
];

function candidates(shell = {}) {
  const rows = opportunities.map(([key, title, suggestion]) =>
    ({ title, suggestion, ...shell.byExplicitMode?.[key] }))
    .filter(({ calls }) => calls >= 2)
    .sort((a, b) => b.calls - a.calls);
  if (!rows.length) console.log('No tracked command shape repeated at least twice.');
  for (const { title, suggestion, calls, clipped, bytes } of rows) {
    console.log(title + ': ' + calls + ' calls, ' + (clipped ?? 0) + ' clipped, ' + (bytes ?? 0) + ' result bytes.');
    console.log('  ' + suggestion);
  }
  console.log('Repeated shapes, not identical tasks or measured savings. No workflow created or changed.');
}

try {
  const [name, arg] = process.argv.slice(2);
  if (name === 'review' && (arg === 'summary' || /^[1-9]\d{0,5}$/.test(arg ?? ''))) review(arg);
  else if (['usage', 'candidates'].includes(name) && /^(?:[1-9]|1[0-4])$/.test(arg ?? '')) audit(Number(arg), name);
  else throw new Error('Invalid evidence workflow arguments.');
} catch (error) {
  console.error(error.code === 'ENOENT' ?
    'Local prerequisite missing (requires Git or Python 3).' :
    error.status ? 'Could not collect local evidence; check the current Git repo or session source.' :
    error.message);
  process.exitCode = 1;
}
