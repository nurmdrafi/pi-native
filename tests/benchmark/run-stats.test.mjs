import assert from 'node:assert/strict';
import test from 'node:test';
import { freehandDiagnostics, pairedRuns, providerAccounting, summarizeRuns, taskCostInterval, taskLatencyInterval, taskRateInterval, toolDiagnostics, usageTotals } from '../../benchmark/lib/run-stats.mjs';

test('provider accounting rejects invalid or incomplete usage independently', () => {
  const event = usage => ({ type: 'message_end', message: { role: 'assistant', usage } });
  assert.deepEqual(providerAccounting(true, [event({ cacheRead: 2, cost: { total: 0.1 } }), event({})]),
    { cachedInput: null, estimatedUsd: null });
  assert.deepEqual(providerAccounting(false, [{ type: 'result', usage: { cached_tokens: -1, cost_usd: '0.1' } }]),
    { cachedInput: null, estimatedUsd: null });
  assert.deepEqual(providerAccounting(false, [{ type: 'result', usage: { cached_tokens: 5, cost_usd: 0, cost_known: false } }]),
    { cachedInput: 5, estimatedUsd: null });
  assert.deepEqual(providerAccounting(true, [event({ cacheRead: 0, cost: { total: 0 } })]),
    { cachedInput: 0, estimatedUsd: 0 });
});

test('usage totals distinguish unknown and unstarted runs from zero usage', () => {
  assert.deepEqual(usageTotals([]), { inputTokens: null, outputTokens: null, cachedInput: null, estimatedUsd: null, missingUsage: 0 });
  assert.deepEqual(usageTotals([
    { inputTokens: 5, outputTokens: 3, cachedInput: 2, estimatedUsd: 0.1 },
    { inputTokens: null, outputTokens: 4, cachedInput: 0, estimatedUsd: null },
  ]), { inputTokens: null, outputTokens: 7, cachedInput: 2, estimatedUsd: null, missingUsage: 1 });
  assert.deepEqual(usageTotals([{ inputTokens: 0, outputTokens: 0, cachedInput: 0, estimatedUsd: 0 }]),
    { inputTokens: 0, outputTokens: 0, cachedInput: 0, estimatedUsd: 0, missingUsage: 0 });
});

test('summaries include failed-run cost and latency', () => {
  assert.deepEqual(summarizeRuns([
    { elapsedMs: 20, estimatedUsd: 1, pass: true },
    { elapsedMs: 100, estimatedUsd: 3, pass: false },
  ]), { medianMs: 60, p95Ms: 100, estimatedUsdPerSuccess: 4 });
});

test('missing cost or successes cannot yield a cost per success', () => {
  assert.equal(summarizeRuns([{ elapsedMs: 10, estimatedUsd: null, pass: true }]).estimatedUsdPerSuccess, null);
  assert.equal(summarizeRuns([{ elapsedMs: 10, estimatedUsd: 1, pass: false }]).estimatedUsdPerSuccess, null);
  assert.equal(summarizeRuns([]).medianMs, null);
});

test('tool diagnostics distinguish gate blocks from ordinary errors', () => {
  assert.deepEqual(toolDiagnostics([
    { type: 'tool_execution_end', isError: true, result: { content: [{ text: 'Permission Gate (Destructive): blocked' }] } },
    { type: 'tool_execution_end', isError: true, result: { content: [{ text: 'command failed' }] } },
    { type: 'tool_execution_end', isError: false },
  ]), { toolErrors: 2, gateBlocks: 1 });
});

test('Freehand diagnostics require explicit exit receipts', () => {
  assert.deepEqual(freehandDiagnostics([
    { type: 'tool_end', result: 'ok\n[exit 0, 0.1s]' },
    { type: 'tool_end', result: 'failed\n[exit 3, 1.0s]' },
  ]), { toolErrors: 1, gateBlocks: null });
  assert.equal(freehandDiagnostics([{ type: 'tool_end', result: 'unknown' }]).toolErrors, null);
});

test('paired results expose missing runs and exclude unknown costs', () => {
  const rows = [
    { task: 'a', trial: 1, arm: 'pi', pass: true, estimatedUsd: 2 },
    { task: 'a', trial: 1, arm: 'other', pass: false, estimatedUsd: 1 },
    { task: 'b', trial: 1, arm: 'pi', pass: true, estimatedUsd: null },
    { task: 'b', trial: 1, arm: 'other', pass: true, estimatedUsd: 1 },
    { task: 'c', trial: 1, arm: 'pi', pass: false },
  ];
  assert.deepEqual(pairedRuns(rows, 'pi', 'other'), { matched: 2, unmatched: 1, bothPass: 1,
    leftOnlyPass: 1, rightOnlyPass: 0, bothFail: 0, costPairs: 1, leftMinusRightUsd: 1 });
  assert.throws(() => pairedRuns([...rows, rows[0]], 'pi', 'other'), /Duplicate/);
});

test('task cost interval is deterministic and requires complete pairs', () => {
  const rows = ['a', 'b'].flatMap(task => [
    { task, trial: 1, arm: 'pi', estimatedUsd: 2 },
    { task, trial: 1, arm: 'other', estimatedUsd: 1 },
  ]);
  assert.deepEqual(taskCostInterval(rows, 'pi', 'other'), { tasks: 2, interval95: [1, 1] });
  assert.deepEqual(taskCostInterval(rows.slice(1), 'pi', 'other'), { tasks: 0, interval95: null });
});

test('latency interval uses matched tasks and median differences', () => {
  const rows = ['a', 'b'].flatMap(task => [
    { task, trial: 1, arm: 'pi', elapsedMs: 10 },
    { task, trial: 1, arm: 'other', elapsedMs: 15 },
  ]);
  assert.deepEqual(taskLatencyInterval(rows, 'pi', 'other'),
    { tasks: 2, medianDifferenceMs: -5, interval95: [-5, -5] });
  assert.equal(taskLatencyInterval(rows.slice(1), 'pi', 'other').interval95, null);
});

test('matching trial numbers in different batches do not create a pair', () => {
  const shared = { task: 'bugfix/t1', trial: 1, pass: true, estimatedUsd: 0.001 };
  const rows = [
    { ...shared, batchId: 'a', arm: 'pi' },
    { ...shared, batchId: 'b', arm: 'freehand' },
  ];
  assert.equal(pairedRuns(rows, 'pi', 'freehand').matched, 0);
  assert.equal(pairedRuns(rows, 'pi', 'freehand').unmatched, 2);
  assert.equal(taskCostInterval(rows, 'pi', 'freehand').interval95, null);
});

test('rate intervals preserve paired tasks and reject missing evidence', () => {
  const rows = ['a', 'b'].flatMap(task => [
    { task, trial: 1, arm: 'pi', pass: true, scopePass: true },
    { task, trial: 1, arm: 'other', pass: false, scopePass: true },
  ]);
  assert.deepEqual(taskRateInterval(rows, 'pi', 'other', 'pass'),
    { tasks: 2, difference: 1, interval95: [1, 1] });
  assert.deepEqual(taskRateInterval(rows, 'pi', 'other', 'scopePass'),
    { tasks: 2, difference: 0, interval95: [0, 0] });
  assert.equal(taskRateInterval(rows.slice(1), 'pi', 'other', 'pass').difference, null);
  assert.throws(() => taskRateInterval(rows, 'pi', 'other', 'unknown'), /Invalid/);
});
