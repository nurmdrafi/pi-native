import { execFileSync } from 'node:child_process';

function review(mode) {
  const records = execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', 'status',
    '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024,
  }).split('\0').filter(Boolean);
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

try {
  const [mode, ...rest] = process.argv.slice(2);
  if (rest.length || (mode !== 'summary' && !/^[1-9]\d{0,5}$/.test(mode ?? ''))) {
    throw new Error('Invalid review inventory arguments.');
  }
  review(mode);
} catch (error) {
  console.error(error.code === 'ENOENT' ? 'Git is required.' :
    error.status ? 'Could not inventory the current Git worktree.' : error.message);
  process.exitCode = 1;
}
