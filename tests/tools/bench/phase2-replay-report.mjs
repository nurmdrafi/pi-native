// Paired report for a Phase 2 replay batch (runs.ndjson from phase2-replay.mjs
// --run). Prints a markdown summary and writes report.json next to the log.
// usage: node tests/tools/bench/phase2-replay-report.mjs <runs.ndjson>
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { strictJsonLines } from './phase1-replay.mjs';

const sum = (values) => values.reduce((a, b) => a + b, 0);

/** Task totals over one finished task. Every stage is collected from the
 * cumulative session file, so the final stage already holds each earlier
 * stage's results and model calls; summing per stage would count the stages
 * before a resume twice. */
export function taskTotals(task) {
  const { results = [], usage = {}, followUps = {}, budget, blocks } = task.stages?.at(-1)?.metrics ?? {};
  const counts = {};
  for (const [cause, count] of Object.entries(blocks ?? {})) counts[cause] = count;
  return {
    passed: task.passed === true,
    overruns: budget?.overruns ?? 0,
    overrunBytes: budget?.overrunBytes ?? 0,
    budgetResults: budget?.results ?? 0,
    notices: budget?.notices ?? 0,
    readBytes: sum(results.filter(({ tool }) => tool === 'piread').map(({ bytes }) => bytes)),
    editBytes: sum(results.filter(({ tool }) => tool === 'piedit').map(({ bytes }) => bytes)),
    readCalls: results.filter(({ tool }) => tool === 'piread').length,
    failedReads: results.filter(({ tool, error }) => tool === 'piread' && error).length,
    continuations: followUps.continuation ?? 0,
    reReads: followUps['re-read'] ?? 0,
    otherFollowUps: followUps.other ?? 0,
    input: usage.input ?? 0,
    totalInput: usage.totalInput ?? 0,
    cacheRead: usage.cacheRead ?? 0,
    cacheWrite: usage.cacheWrite ?? 0,
    peak: usage.peak ?? 0,
    blocks: counts,
  };
}

export function pairs(records) {
  const started = new Map();
  const finished = new Map();
  for (const record of records) {
    if (record.type === 'started') started.set(record.index, record);
    else if (record.type === 'finished') finished.set(record.index, record);
  }
  const byPair = new Map();
  for (const [index, task] of finished) {
    const pick = started.get(index);
    if (!pick) continue;
    const entry = byPair.get(pick.pair) ?? { id: pick.id };
    entry[pick.trial ? 'trial' : 'control'] = taskTotals(task);
    byPair.set(pick.pair, entry);
  }
  return [...byPair.entries()].map(([pair, arms]) => ({ pair, ...arms })).filter(({ control, trial }) => control && trial);
}

const METRICS = ['overruns', 'overrunBytes', 'readBytes', 'readCalls', 'continuations', 'reReads', 'otherFollowUps', 'input', 'totalInput', 'peak'];

/** Per-pair trial − control deltas, then median and nearest-rank p90. */
export function pairedDeltas(pairs) {
  const deltas = {};
  for (const metric of METRICS) {
    const values = pairs.map(({ control, trial }) => trial[metric] - control[metric]).sort((a, b) => a - b);
    deltas[metric] = { values, median: quantile(values, 0.5), p90: quantile(values, 0.9) };
  }
  const pct = (metric) => {
    const values = pairs.filter(({ control }) => control[metric] > 0)
      .map(({ control, trial }) => (trial[metric] - control[metric]) / control[metric] * 100).sort((a, b) => a - b);
    return { values, median: quantile(values, 0.5), p90: quantile(values, 0.9) };
  };
  deltas.totalInputPct = pct('totalInput');
  deltas.inputPct = pct('input');
  return deltas;
}

function quantile(sorted, q) {
  if (!sorted.length) return undefined;
  const rank = Math.ceil(q * sorted.length);
  const hi = sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
  if (q !== 0.5 || sorted.length % 2) return hi;
  return (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
}

const n = (v) => v === undefined ? 'n/a' : Number.isInteger(v) ? String(v) : v.toFixed(1);
const both = (pairs, pick) => pairs.map(pick).reduce((a, b) => a + b, 0);

export function report(records) {
  const setup = records.find(({ type }) => type === 'setup');
  const errors = records.filter(({ type }) => type === 'error');
  const all = pairs(records);
  const bound = all.filter(({ control }) => control.overruns > 0);
  const arms = (rows) => ({
    control: { overruns: both(rows, ({ control }) => control.overruns), readBytes: both(rows, ({ control }) => control.readBytes),
      readCalls: both(rows, ({ control }) => control.readCalls), input: both(rows, ({ control }) => control.input),
      passed: rows.filter(({ control }) => control.passed).length, blocks: mergeBlocks(rows.map(({ control }) => control.blocks)) },
    trial: { overruns: both(rows, ({ trial }) => trial.overruns), readBytes: both(rows, ({ trial }) => trial.readBytes),
      readCalls: both(rows, ({ trial }) => trial.readCalls), input: both(rows, ({ trial }) => trial.input),
      passed: rows.filter(({ trial }) => trial.passed).length, blocks: mergeBlocks(rows.map(({ trial }) => trial.blocks)) },
  });
  return {
    setup, errors: errors.map(({ index, error }) => ({ index, error })), pairs: all.length, boundPairs: bound.length,
    all: { count: all.length, ...arms(all), deltas: pairedDeltas(all) },
    bound: { count: bound.length, ...arms(bound), deltas: pairedDeltas(bound) },
    // Per task, so a rerun of a few tasks reads task by task.
    tasks: [...new Set(all.map(({ id }) => id))].map((id) => {
      const rows = all.filter(({ id: known }) => known === id);
      return { id, count: rows.length, ...arms(rows), deltas: pairedDeltas(rows) };
    }),
    receipts: all.map(({ pair, control, trial }) => ({ pair, control, trial })),
  };
}

function mergeBlocks(list) {
  const out = {};
  for (const blocks of list) for (const [cause, count] of Object.entries(blocks)) out[cause] = (out[cause] ?? 0) + count;
  return out;
}

export function markdown(r) {
  const d = (set, key) => `${n(set.deltas[key].median)} / ${n(set.deltas[key].p90)}`;
  const dp = (set, key) => { const v = set.deltas[key]; return `${n(v.median)}% / ${n(v.p90)}%`; };
  const line = (label, key) => `| ${label} | ${d(r.all, key)} | ${d(r.bound, key)} |`;
  const pct = (label, key) => `| ${label} | ${dp(r.all, key)} | ${dp(r.bound, key)} |`;  const rows = [
    `Pairs: ${r.pairs} (${r.boundPairs} with a control overrun). Tasks passed: control ${r.all.control.passed}/${r.all.count}, trial ${r.all.trial.passed}/${r.all.count}. Errors: ${r.errors.length}.`,
    '', `| Metric (median / p90 paired delta, trial − control) | All ${r.all.count} pairs | ${r.bound.count} pairs with control overruns |`, '| --- | ---: | ---: |',
    line('Overrunning results', 'overruns'), line('Overrun bytes', 'overrunBytes'), line('`piread` bytes', 'readBytes'), line('Read calls', 'readCalls'),
    line('Continuation reads', 'continuations'), line('Re-reads', 'reReads'), line('Other follow-ups', 'otherFollowUps'),
    line('Uncached input tokens', 'input'), pct('Total input change', 'totalInputPct'), pct('Uncached input change', 'inputPct'), line('Peak context tokens', 'peak'),
    '', `Totals: overruns ${r.all.control.overruns} → ${r.all.trial.overruns}; \`piread\` bytes ${r.all.control.readBytes} → ${r.all.trial.readBytes}.`,
    `Gate blocks by cause: control ${JSON.stringify(r.all.control.blocks)}; trial ${JSON.stringify(r.all.trial.blocks)}.`, '',
    '| Task | Pairs | Read bytes | Read calls | Total input change | Uncached input | Passed |', '| --- | ---: | ---: | ---: | ---: | ---: | --- |',
    ...r.tasks.map(({ id, count, control, trial, deltas }) =>
      `| ${id} | ${count} | ${control.readBytes} → ${trial.readBytes} | ${control.readCalls} → ${trial.readCalls} | ${dp({ deltas }, 'totalInputPct')} | ${control.input} → ${trial.input} | ${control.passed}/${count} → ${trial.passed}/${count} |`),
    '',
    '| Pair | Overruns | Read bytes | Read calls | Uncached input | Total input | Passed |', '| --- | ---: | ---: | ---: | ---: | ---: | --- |',
    ...r.receipts.map(({ pair, control, trial }) => `| ${pair} | ${control.overruns} → ${trial.overruns} | ${control.readBytes} → ${trial.readBytes} | ${control.readCalls} → ${trial.readCalls} | ${control.input} → ${trial.input} | ${control.totalInput} → ${trial.totalInput} | ${control.passed ? 'ok' : 'FAIL'} → ${trial.passed ? 'ok' : 'FAIL'} |`),
  ];
  return rows.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file] = process.argv.slice(2);
  if (!file) throw new Error('Usage: node tests/tools/bench/phase2-replay-report.mjs <runs.ndjson>');
  const r = report(strictJsonLines(readFileSync(file, 'utf8')));
  writeFileSync(join(dirname(file), 'report.json'), `${JSON.stringify(r, null, 1)}\n`, { flag: 'wx', mode: 0o600 });
  console.log(markdown(r));
}
