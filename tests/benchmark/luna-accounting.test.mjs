import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmarkLunaAccounting, priceLuna, lunaUsage } from '../../benchmark/lib/luna-accounting.mjs';

test('prices disjoint input, read, write and output counts', () => {
  assert.equal(priceLuna({ input: 12000, read: 4000, write: 7000, output: 1000 }), 0.001515);
  assert.equal(priceLuna({ input: 1, read: 2, write: 0, output: 0 }), null);
  assert.equal(priceLuna({ input: 272001, read: 0, write: 0, output: 0 }), null);
});

test('normalizes both harness formats and rejects missing usage', () => {
  const freehand = lunaUsage('freehand', [{ type: 'result', usage: {
    input_tokens: 10, cached_tokens: 4, cache_write_tokens: 2, output_tokens: 3 } }]);
  const pi = lunaUsage('pi-wrapper', [{ type: 'message_end', message: { role: 'assistant',
    usage: { input: 4, cacheRead: 4, cacheWrite: 2, output: 3 } } }]);
  assert.deepEqual(pi, freehand);
  assert.equal(lunaUsage('freehand', [{ type: 'result', usage: { input_tokens: 10 } }]), null);
  assert.equal(lunaUsage('pi-wrapper', [{ type: 'message_end', message: { role: 'assistant' } }]), null);
});

test('comparison prices both harnesses consistently and keeps provider receipts separate', () => {
  const freehand = benchmarkLunaAccounting('freehand', [{ type: 'result', usage: {
    input_tokens: 10, cached_tokens: 4, cache_write_tokens: 2, output_tokens: 3, cost_usd: 0.9 } }]);
  const pi = benchmarkLunaAccounting('pi-wrapper', [{ type: 'message_end', message: { role: 'assistant',
    usage: { input: 4, cacheRead: 4, cacheWrite: 2, output: 3, cost: { total: 0.8 } } } }]);
  assert.equal(freehand.estimatedUsd, pi.estimatedUsd);
  assert.equal(freehand.harnessReportedUsd, 0.9);
  assert.equal(pi.harnessReportedUsd, 0.8);
  assert.equal(benchmarkLunaAccounting('freehand', []).estimatedUsd, null);
});
