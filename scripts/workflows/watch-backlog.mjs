import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';

const known = ['misfire', 'contradiction', 'rule-gap', 'lesson', 'test-fail'];
const maxBytes = 64 * 1024 * 1024;
const maxRecordBytes = 2 * 1024 * 1024;

function snapshot(file) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > maxBytes) throw new Error('Ledger is not a regular file within the 64 MiB read limit.');
    // Read the observed prefix in bounded chunks; never load the append-only
    // history into memory or expose raw task records.
    const latest = new Map();
    const decoder = new StringDecoder('utf8');
    const buffer = Buffer.alloc(64 * 1024);
    let pending = '';
    function accept(line) {
      if (!line.trim()) return;
      if (Buffer.byteLength(line) > maxRecordBytes) throw new Error('Ledger record exceeds the 2 MiB read limit.');
      let row;
      try { row = JSON.parse(line); } catch { throw new Error('Ledger has an incomplete or invalid record; retry after collection finishes.'); }
      if (!row || typeof row.key !== 'string' || typeof row.status !== 'string') {
        throw new Error('Ledger has an invalid task record.');
      }
      latest.set(row.key, { class: row.class, status: row.status });
    }
    for (let offset = 0; offset < stat.size;) {
      const count = readSync(fd, buffer, 0, Math.min(buffer.length, stat.size - offset), offset);
      if (!count) throw new Error('Ledger changed during read; retry the snapshot.');
      offset += count;
      const lines = (pending + decoder.write(buffer.subarray(0, count))).split('\n');
      pending = lines.pop();
      if (Buffer.byteLength(pending) > maxRecordBytes) throw new Error('Ledger record exceeds the 2 MiB read limit.');
      for (const line of lines) accept(line);
    }
    accept(pending + decoder.end());
    return { rows: [...latest.values()], lastWrite: stat.mtime.toISOString() };
  } finally {
    closeSync(fd);
  }
}

try {
  const home = process.env.PI_CODING_AGENT_DIR || process.env.PGATE_HOME || join(homedir(), '.pi', 'agent');
  const { rows, lastWrite } = snapshot(join(home, '.cache', 'harness-watch', 'tasks.ndjson'));
  const open = rows.filter((task) => task.status === 'open');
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
