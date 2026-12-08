import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markdown, pairs, pairedDeltas, report, taskTotals } from './phase2-replay-report.mjs';

const task = (overruns, readBytes, input, extra = {}) => ({
  passed: extra.passed ?? true,
  stages: [{
    passed: extra.passed ?? true, failures: extra.passed ? [] : ['reply'], files: {},
    metrics: {
      results: [
        { tool: 'piread', bytes: readBytes, error: false },
        { tool: 'piedit', bytes: 49, error: !!extra.block, reason: extra.block ? 'Anchor Guard (Unread): x' : undefined },
      ],
      usage: { calls: 2, input, cacheRead: 1000, cacheWrite: 0, output: 10, totalInput: input + 1000, peak: input + 500 },
      budget: { results: 1, overruns, overrunBytes: overruns * 100, notices: overruns, byTool: { piread: { results: 1, bytes: readBytes, overruns } } },
      followUps: { first: 1, continuation: extra.continuation ?? 0, 're-read': 0, other: 0 },
      blocks: extra.block ? { 'Anchor Guard (Unread)': 1 } : {},
    },
  }],
});

// 12 pairs; pair k has control input 1000 + 10k and trial input 1000 + 10k + k (delta k).
const records = [{ type: 'setup', cap: 24 }];
let index = 0;
for (let k = 0; k < 12; k++) {
  for (const trial of k % 2 ? [1, 0] : [0, 1]) {
    records.push({ type: 'started', index, pair: `case-${k + 1}`, id: 'case', trial });
    const input = 1000 + 10 * k + (trial ? k : 0);
    records.push({ type: 'finished', index, ...task(trial ? 0 : k % 3 === 0 ? 1 : 0, 8000, input, trial && k === 5 ? { block: true, passed: false } : {}) });
    index++;
  }
}
records.push({ type: 'started', index, pair: 'unfinished', id: 'case', trial: 0 }); // unfinished: dropped

test('task totals read the final stage; pairs join both arms and drop unfinished tasks', () => {
  const totals = taskTotals(task(1, 8000, 1500, { block: true, continuation: 2 }));
  assert.deepEqual([totals.passed, totals.overruns, totals.overrunBytes, totals.readBytes, totals.readCalls, totals.editBytes], [true, 1, 100, 8000, 1, 49]);
  assert.deepEqual([totals.continuations, totals.reReads, totals.otherFollowUps], [2, 0, 0]);
  assert.deepEqual([totals.input, totals.totalInput, totals.cacheRead, totals.peak], [1500, 2500, 1000, 2000]);
  assert.deepEqual(totals.blocks, { 'Anchor Guard (Unread)': 1 });
  const joined = pairs(records);
  assert.equal(joined.length, 12);
  assert.ok(joined.every(({ control, trial }) => control && trial));
  assert.equal(joined[0].control.input, 1000);
  assert.equal(joined[0].trial.input, 1000);
  assert.equal(joined[11].trial.input - joined[11].control.input, 11);
});

test('paired deltas use median and nearest-rank p90 over per-pair trial − control', () => {
  const { input, totalInput, totalInputPct } = pairedDeltas(pairs(records));
  assert.deepEqual(input.values, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(input.median, 5.5);
  assert.equal(input.p90, 10);
  assert.equal(totalInput.median, 5.5);
  assert.equal(Math.abs(totalInputPct.median - (500 / 2050 + 600 / 2060) / 2) < 1e-9, true);
  assert.equal(pairedDeltas([]).input.median, undefined);
});

test('a resumed task is totalled once: every stage is collected from the cumulative session file', () => {
  const first = task(0, 8000, 1500).stages[0];
  const second = task(0, 4000, 2500).stages[0];
  // After a resume the runner re-collects the whole session, so stage 2
  // repeats stage 1's results and model calls before its own.
  const resumed = { ...second, metrics: {
    ...second.metrics,
    results: [...first.metrics.results, ...second.metrics.results],
    usage: { calls: 4, input: 4000, cacheRead: 2000, cacheWrite: 0, output: 20, totalInput: 6000, peak: 3000 },
    budget: { results: 2, overruns: 0, overrunBytes: 0, notices: 0, byTool: {} },
    followUps: { first: 1, continuation: 0, 're-read': 0, other: 1 },
  } };
  const totals = taskTotals({ passed: true, stages: [first, resumed] });
  assert.deepEqual([totals.readCalls, totals.readBytes, totals.budgetResults], [2, 12000, 2]);
  assert.deepEqual([totals.input, totals.totalInput, totals.cacheRead, totals.peak], [4000, 6000, 2000, 3000]);
  assert.deepEqual([totals.otherFollowUps, totals.notices], [1, 0]);
  assert.deepEqual(taskTotals({ passed: false, stages: [] }).readCalls, 0);
});

test('report separates all pairs from pairs whose control arm overran and renders receipts', () => {
  const r = report(records);
  assert.equal(r.pairs, 12);
  assert.equal(r.boundPairs, 4); // k = 0, 3, 6, 9 overrun in control
  assert.equal(r.all.control.overruns, 4);
  assert.equal(r.all.trial.overruns, 0);
  assert.equal(r.all.trial.passed, 11);
  assert.equal(r.all.control.passed, 12);
  assert.deepEqual(r.all.trial.blocks, { 'Anchor Guard (Unread)': 1 });
  assert.deepEqual(r.errors, []);
  const md = markdown(r);
  assert.match(md, /Pairs: 12 \(4 with a control overrun\)/);
  assert.match(md, /\| Overrunning results \| 0 \/ 0 \| -1 \/ -1 \|/);
  assert.match(md, /\| `piread` bytes \| 0 \/ 0 \| 0 \/ 0 \|/);
  assert.match(md, /\| Total input change \| 0\.3% \/ 0\.5% \|/);
  assert.match(md, /case-1 \| 1 → 0 \| 8000 → 8000 \| 1 → 1 \| 1000 → 1000 \| 2000 → 2000 \| ok → ok \|/);
});

test('report groups pairs per task, so a rerun of a few tasks reads task by task', () => {
  const mixed = [{ type: 'setup', cap: 4 }];
  let index = 0;
  for (const [id, delta] of [['alpha', 100], ['beta', -100]]) {
    for (const trial of [0, 1]) {
      mixed.push({ type: 'started', index, pair: `${id}-1`, id, trial });
      mixed.push({ type: 'finished', index, ...task(0, 8000, 1000 + (trial ? delta : 0)) });
      index++;
    }
  }
  const r = report(mixed);
  assert.deepEqual(r.tasks.map(({ id, count }) => [id, count]), [['alpha', 1], ['beta', 1]]);
  assert.deepEqual(r.tasks.map(({ deltas }) => deltas.input.median), [100, -100]);
  const md = markdown(r);
  assert.match(md, /\| Task \| Pairs \| Read bytes \| Read calls \| Total input change \| Uncached input \| Passed \|/);
  assert.match(md, /\| alpha \| 1 \| 8000 → 8000 \| 1 → 1 \| 5% \/ 5% \| 1000 → 1100 \| 1\/1 → 1\/1 \|/);
  assert.match(md, /\| beta \| 1 \| 8000 → 8000 \| 1 → 1 \| -5% \/ -5% \| 1000 → 900 \| 1\/1 → 1\/1 \|/);
});
