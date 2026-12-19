import { readFileSync } from 'node:fs';

// Resume a stopped batch without replacing failed or timed-out observations.
export function resumeRows(path, taskIds, arms, trials) {
  if (!path) return [];
  const events = readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse);
  const rows = events.filter(event => event.event === 'result');
  const batch = rows[0]?.batchId;
  const seen = new Set();
  if (!batch) throw new Error('Resume input has no batch results');
  for (const row of rows) {
    const key = JSON.stringify([row.task, row.arm, row.trial]);
    if (row.batchId !== batch || !taskIds.includes(row.task) || !arms.includes(row.arm) ||
        !Number.isInteger(row.trial) || row.trial < 1 || row.trial > trials || seen.has(key) ||
        (!row.completed && row.error !== 'ETIMEDOUT'))
      throw new Error('Invalid resume result: ' + key);
    seen.add(key);
  }
  return rows;
}
