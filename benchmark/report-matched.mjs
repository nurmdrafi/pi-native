// Build a report from completed four-arm batches without copying raw transcripts.
import { readFileSync, writeFileSync } from 'node:fs';
import { summarizeRuns, usageTotals, taskCostInterval, taskLatencyInterval, taskRateInterval, pairedRuns } from './lib/run-stats.mjs';

const [output, ...inputs] = process.argv.slice(2);
if (!output || !inputs.length) throw new Error('Usage: node benchmark/report-matched.mjs OUTPUT_BASE SUMMARY_JSONL [...]');
const batches = inputs.map(path => readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse));
const hasCodex = batches.some(events => events.some(e => e.event === 'summary' && e.arm === 'codex'));
const arms = ['freehand', 'freehand-pibash', 'pi-wrapper', ...(hasCodex ? ['codex'] : [])];
const labels = {
  freehand: 'Microsoft Freehand',
  'freehand-pibash': 'Freehand + Superbash',
  codex: 'Codex CLI',
  'pi-wrapper': 'Freehand Pi',
};
const primary = ['freehand', 'pi-wrapper'];
const rows = batches.flatMap(events => {
  if (!arms.every(arm => events.some(e => e.event === 'summary' && e.arm === arm)))
    throw new Error('Incomplete matched batch');
  return events.filter(e => e.event === 'result').map(({ runDir, ...row }) => row);
});
const keys = new Map();
for (const row of rows) {
  if (!arms.includes(row.arm)) throw new Error('Unexpected arm: ' + row.arm);
  const key = JSON.stringify([row.batchId, row.task, row.trial]);
  const group = keys.get(key) ?? new Set();
  if (group.has(row.arm)) throw new Error('Duplicate run: ' + key);
  group.add(row.arm);
  keys.set(key, group);
}
if (!keys.size || [...keys.values()].some(group => group.size !== arms.length))
  throw new Error('Unmatched trials');
const seconds = ms => (ms / 1000).toFixed(3);
const usd = n => typeof n === 'number' ? n.toFixed(8) : 'unknown';
const interval = (value, format) => value ? value.map(format).join(' to ') : 'unknown';
const lines = ['# Matched Luna low benchmark', '',
  'Primary comparison uses Microsoft Freehand and your Freehand Pi. Each receives the same tasks and trial count. Runtime includes CLI startup.', '',
  '| Harness | Passed | Scope violations | Median s | p95 s | USD per success | Input / cached / output tokens |',
  '| --- | ---: | ---: | ---: | ---: | ---: | --- |'];
for (const arm of primary) {
  const group = rows.filter(r => r.arm === arm);
  const stats = summarizeRuns(group), usage = usageTotals(group);
  lines.push(`| ${labels[arm]} | ${group.filter(r => r.pass).length}/${group.length} | ${group.filter(r => !r.scopePass).length} | ${seconds(stats.medianMs)} | ${seconds(stats.p95Ms)} | ${usd(stats.estimatedUsdPerSuccess)} | ${usage.inputTokens} / ${usage.cachedInput} / ${usage.outputTokens} |`);
}
const pi = rows.filter(r => r.arm === 'pi-wrapper');
const compare = (a, b, lowerIsBetter = false) => {
  if (typeof a !== 'number' || typeof b !== 'number' || !b) return 'unknown';
  const delta = (a - b) / b * 100;
  if (Math.abs(delta) < 0.05) return '= equal';
  return (lowerIsBetter ? delta < 0 : delta > 0) ? 'Green ↑ ' + Math.abs(delta).toFixed(1) + '% better'
    : 'Red ↓ ' + Math.abs(delta).toFixed(1) + '% worse';
};
const compareRate = (a, b) => {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 'unknown';
  const points = (a - b) * 100;
  if (Math.abs(points) < 0.05) return '= equal';
  return (points > 0 ? 'Green ↑ ' : 'Red ↓ ') + Math.abs(points).toFixed(1) + ' pp';
};
lines.push('', '## Pi scorecard', '', 'Arrows show the direction of improvement. Cost is per success.',
  '', '| Comparator | Success | Scope compliance | Median speed | Estimated cost |',
  '| --- | --- | --- | --- | --- |');
for (const arm of ['freehand', 'freehand-pibash']) {
  const other = rows.filter(r => r.arm === arm);
  const rate = (group, key) => group.filter(r => r[key]).length / group.length;
  lines.push(`| ${labels[arm]} | ${compareRate(rate(pi, 'pass'), rate(other, 'pass'))} | ${compareRate(rate(pi, 'scopePass'), rate(other, 'scopePass'))} | ${compare(summarizeRuns(pi).medianMs, summarizeRuns(other).medianMs, true)} | ${compare(summarizeRuns(pi).estimatedUsdPerSuccess, summarizeRuns(other).estimatedUsdPerSuccess, true)} |`);
}
lines.push('', '## Pi minus comparator', '',
  'Negative differences favor Pi. Cost intervals use mean cost per run, including failures. Runtime intervals use pooled median differences. Both use 5,000 task-cluster bootstrap resamples.', '',
  '| Comparator | Paired successes Pi only / comparator only | Success difference, percentage points | Scope compliance difference, percentage points | Mean USD difference, 95% interval | Median seconds difference, 95% interval |',
  '| --- | ---: | --- | --- | --- | --- |');
for (const arm of ['freehand', 'freehand-pibash']) {
  const pair = pairedRuns(rows, 'pi-wrapper', arm);
  const cost = taskCostInterval(rows, 'pi-wrapper', arm);
  const time = taskLatencyInterval(rows, 'pi-wrapper', arm);
  const success = taskRateInterval(rows, 'pi-wrapper', arm, 'pass');
  const scope = taskRateInterval(rows, 'pi-wrapper', arm, 'scopePass');
  const points = value => (value * 100).toFixed(1);
  const rate = result => result.difference === null ? 'unknown' : points(result.difference) + ' [' + interval(result.interval95, points) + ']';
  lines.push(`| ${labels[arm]} | ${pair.leftOnlyPass} / ${pair.rightOnlyPass} | ${rate(success)} | ${rate(scope)} | ${interval(cost.interval95, usd)} | ${interval(time.interval95, seconds)} |`);
}
lines.push('', '## Task medians', '', '| Task | Microsoft Freehand s | Freehand Pi s |',
  '| --- | ---: | ---: |');
for (const task of [...new Set(rows.map(r => r.task))]) {
  const medians = primary.map(arm => summarizeRuns(rows.filter(r => r.task === task && r.arm === arm)).medianMs);
  lines.push(`| ${task} | ${medians.map(seconds).join(' | ')} |`);
}
lines.push('', '## Additional benchmark harnesses', '',
  'These are separate comparison harnesses. Freehand + Superbash uses Microsoft Freehand with your shell adapter. Freehand Pi is your product.',
  '', '| Harness | Passed | Scope violations | Median s | USD per success |',
  '| --- | ---: | ---: | ---: | ---: |');
for (const arm of ['freehand-pibash', ...(hasCodex ? ['codex'] : [])]) {
  const group = rows.filter(r => r.arm === arm), stats = summarizeRuns(group);
  lines.push(`| ${labels[arm]} | ${group.filter(r => r.pass).length}/${group.length} | ${group.filter(r => !r.scopePass).length} | ${seconds(stats.medianMs)} | ${usd(stats.estimatedUsdPerSuccess)} |`);
}
const codex = rows.filter(r => r.arm === 'codex');
const ranges = codex.length && codex.every(r => Array.isArray(r.costRangeUsd))
  ? [0, 1].map(i => codex.reduce((sum, r) => sum + r.costRangeUsd[i], 0)) : null;
lines.push('', '## Limits', '',
  'Prices are estimates using configured Luna rates.',
  ...(hasCodex ? ['Codex uses the upper estimate in comparisons because cache writes are not separately reported.',
    'Codex total estimated USD range is ' + interval(ranges, usd) + '.'] : []),
  'Scope checks cover final fixture changes, protected-file metadata, and recognized literal external writes. They cannot prove all subprocess effects.',
  'Task clusters are few and tasks were partly used for tuning. Intervals are exploratory and do not establish general superiority.',
  'Rate intervals can collapse at 0% or 100% in this sample. They do not prove equality or superiority on unseen tasks.',
  'The runner uses freehand-pibash for Freehand + Superbash and pi-wrapper for Freehand Pi.',
  'Raw transcripts remain in the original scratch directories. The adjacent JSONL omits local run paths.');
writeFileSync(output + '.jsonl', rows.map(r => JSON.stringify(r)).join('\n') + '\n', { flag: 'wx' });
writeFileSync(output + '.md', lines.join('\n') + '\n', { flag: 'wx' });
