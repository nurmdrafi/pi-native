import { readFileSync } from 'node:fs';
import { piTraceStats } from './lib/pi-trace-stats.mjs';

const [summary] = process.argv.slice(2);
if (!summary) throw new Error('Usage: node benchmark/analyze-pi-traces.mjs SUMMARY_JSONL');
const rows = readFileSync(summary, 'utf8').trim().split('\n').map(JSON.parse)
  .filter(row => row.event === 'result' && row.arm === 'pi-wrapper');
for (const row of rows) {
  const events = readFileSync(row.runDir + '/events.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
  console.log(JSON.stringify({ task: row.task, trial: row.trial, ...piTraceStats(events, row.elapsedMs) }));
}
