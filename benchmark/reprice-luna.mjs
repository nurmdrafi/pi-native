// Reprice recorded four-arm runs with one rate card. No model calls.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eventsFrom } from './head-to-head.mjs';
import { lunaUsage } from './lib/luna-accounting.mjs';

const logs = process.argv.slice(2);
if (!logs.length) throw new Error('Usage: node benchmark/reprice-luna.mjs OUTPUT_JSONL...');
const rows = [];
for (const log of logs) for (const event of eventsFrom(readFileSync(log, 'utf8'))) {
  if (event.event !== 'result') continue;
  const events = eventsFrom(readFileSync(join(event.runDir, 'events.jsonl'), 'utf8'));
  const modelCalls = event.arm.startsWith('pi-')
    ? events.filter(e => e.type === 'message_end' && e.message?.role === 'assistant').length || null
    : events.findLast(e => e.type === 'result')?.usage?.model_calls ?? null;
  rows.push({ task: event.task, arm: event.arm, trial: event.trial, pass: event.pass,
    scopePass: event.scopePass, modelCalls, usage: lunaUsage(event.arm, events) });
}
for (const row of rows) console.log(JSON.stringify({ event: 'run', ...row }));
for (const arm of new Set(rows.map(r => r.arm))) {
  const group = rows.filter(r => r.arm === arm);
  const known = group.every(r => r.usage !== null);
  const totals = known ? Object.fromEntries(['input', 'read', 'write', 'output', 'usd']
    .map(k => [k, group.reduce((n, r) => n + r.usage[k], 0)])) : null;
  const passes = group.filter(r => r.pass).length;
  console.log(JSON.stringify({ event: 'summary', arm, runs: group.length, passes,
    modelCalls: group.every(r => Number.isSafeInteger(r.modelCalls) && r.modelCalls > 0)
      ? group.reduce((n, r) => n + r.modelCalls, 0) : null,
    missingUsage: group.filter(r => !r.usage).length, totals,
    usdPerSuccess: totals && passes ? totals.usd / passes : null }));
}
