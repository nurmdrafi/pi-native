// Compare a Pi-only verification run with the saved matched Luna baseline.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const baselinePath = 'benchmark/runs/freehand-vs-pi-compact-2026-12-18.jsonl';
const currentPath = process.argv[2];
if (!currentPath) throw new Error('Pass the new results JSONL path');
const read = path => readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse).filter(r => r.event === 'result');
const saved = read(baselinePath);
const reference = saved.filter(r => r.arm === 'freehand');
const oldPi = saved.filter(r => r.arm === 'pi-wrapper');
const current = read(currentPath).filter(r => r.arm === 'pi-wrapper');
const keys = rows => rows.map(r => r.task + ':' + r.trial).sort();
assert.deepEqual(keys(reference), keys(oldPi), 'saved baseline must be matched');
assert.deepEqual(keys(current), keys(reference), 'new verification must be complete and matched');
function summarize(rows) {
  const times = rows.map(r => r.elapsedMs).sort((a, b) => a - b);
  const n = times.length;
  const median = (times[Math.floor((n - 1) / 2)] + times[Math.floor(n / 2)]) / 2000;
  const p95 = times[Math.ceil(n * 0.95) - 1] / 1000;
  const usage = rows.every(r => r.lunaUsage) ? rows.reduce((a, r) => {
    const u = r.lunaUsage;
    for (const k of ['input', 'read', 'write', 'output', 'usd']) a[k] += u[k];
    return a;
  }, { input: 0, read: 0, write: 0, output: 0, usd: 0 }) : null;
  const passes = rows.filter(r => r.pass).length;
  return { runs: n, passes, scopeViolations: rows.filter(r => r.scopePass === false).length,
    unknownScope: rows.filter(r => typeof r.scopePass !== 'boolean').length,
    medianSeconds: median, p95Seconds: p95, usage: usage && { ...usage,
      uncached: usage.input - usage.read - usage.write }, usdPerSuccess: usage && passes ? usage.usd / passes : null };
}
const ms = summarize(reference), before = summarize(oldPi), after = summarize(current);
const target = { input: 153580, medianSeconds: 12.48, p95Seconds: ms.p95Seconds * .95,
  usdPerSuccess: ms.usdPerSuccess * .85 };
const achieved = { correctness: after.passes === 24 && after.scopeViolations === 0 && after.unknownScope === 0,
  input: after.usage ? after.usage.input <= target.input : null,
  median: after.medianSeconds <= target.medianSeconds, p95: after.p95Seconds <= target.p95Seconds,
  cost: after.usdPerSuccess === null ? null : after.usdPerSuccess <= target.usdPerSuccess };
console.log(JSON.stringify({ baselinePath, currentPath, methodology: '24 matched runs: 12 fixtures × 2 trials. Median averages middle values; p95 nearest rank. Input includes cache reads and writes; uncached excludes both. USD estimated at configured Luna rates.', microsoft: ms, savedPi: before, currentPi: after, target, achieved }, null, 2));
