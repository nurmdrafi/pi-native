import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { foldTasks } from '../lib/harness-tasks.mjs';

const known = ['misfire', 'contradiction', 'rule-gap', 'lesson', 'test-fail'];
const maxBytes = 2 * 1024 * 1024;

function snapshot(file) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > maxBytes) throw new Error('Ledger is not a regular file within the 2 MiB read limit.');
    // Read only the bytes observed on open; a concurrent append must not extend this snapshot.
    const data = Buffer.alloc(stat.size);
    const bytes = readSync(fd, data, 0, data.length, 0);
    if (bytes !== data.length) throw new Error('Ledger changed during read; retry the snapshot.');
    const rows = [];
    for (const line of data.toString('utf8').split('\n')) {
      if (!line.trim()) continue;
      let row;
      try { row = JSON.parse(line); } catch { throw new Error('Ledger has an incomplete or invalid record; retry after collection finishes.'); }
      if (!row || typeof row.key !== 'string' || typeof row.status !== 'string') {
        throw new Error('Ledger has an invalid task record.');
      }
      rows.push(row);
    }
    return { rows, lastWrite: stat.mtime.toISOString() };
  } finally {
    closeSync(fd);
  }
}

try {
  const home = process.env.PI_CODING_AGENT_DIR || process.env.PGATE_HOME || join(homedir(), '.pi', 'agent');
  const { rows, lastWrite } = snapshot(join(home, '.cache', 'harness-watch', 'tasks.ndjson'));
  const open = foldTasks(rows).filter((task) => task.status === 'open');
  console.log('Saved backlog | ' + open.length + ' open task(s) | last ledger write ' + lastWrite);
  const summary = new Map();
  for (const task of open) {
    const label = known.includes(task.class) ? task.class : 'other';
    summary.set(label, (summary.get(label) ?? 0) + 1);
  }
  for (const [label, count] of [...summary].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    console.log(label + ': ' + count);
  }
  console.log('Saved tasks only; no new sessions scanned. Last ledger write is not the last scan time.');
} catch (error) {
  console.error(error.code === 'ENOENT' ? 'No saved harness-watch task ledger. No collection was run.' :
    error.code ? 'Could not safely read the saved harness-watch task ledger.' : error.message);
  process.exitCode = 1;
}
