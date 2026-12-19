// Offline warm shell comparison. Run with node --experimental-strip-types benchmark/shell-latency.mjs.
import register, { __resetDaemonForTest } from '../extensions/superbash/index.ts';
import { createBashTool } from '@earendil-works/pi-coding-agent';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const iterations = Number(process.env.BENCH_ITERATIONS ?? 20);
if (!Number.isSafeInteger(iterations) || iterations < 2 || iterations > 1000)
  throw new Error('BENCH_ITERATIONS must be an integer from 2 to 1000');
let shell;
register({ on() {}, registerTool(tool) { shell = tool; } });
const root = fileURLToPath(new URL('../', import.meta.url));
const builtin = createBashTool(root);
const ctx = { cwd: root, sessionManager: { getSessionId: () => 'bench', getSessionFile: () => undefined } };
const commands = ['printf hello', 'printf "one\\ntwo\\n"', 'rg -n "function bar" extensions/session-inspection/bars.ts'];
function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { p50: +median.toFixed(2), p95: +sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(2) };
}
try {
  for (const command of commands) {
    const times = [[], []];
    for (let i = 0; i < iterations + 4; i++) {
      const outputs = [];
      for (const arm of i % 2 ? [1, 0] : [0, 1]) {
        const start = performance.now();
        const result = await (arm ? shell : builtin).execute('bench', { command }, undefined, undefined, ctx);
        if (result.isError) throw new Error(JSON.stringify(result.content));
        if (i >= 4) times[arm].push(performance.now() - start);
        outputs[arm] = result.content.filter(part => part.type === 'text').map(part => part.text).join('\n');
      }
      assert.equal(outputs[1], outputs[0], `Shell output differs for ${command}`);
    }
    console.log(JSON.stringify({ command, iterations, builtinMs: stats(times[0]), superbashMs: stats(times[1]) }));
  }
} finally { __resetDaemonForTest(); }
