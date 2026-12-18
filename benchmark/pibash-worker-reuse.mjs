// Local execution only. Set PI_BASH_BIN to the wrapper's built pibash binary.
import { performance } from 'node:perf_hooks';
import register, { __resetDaemonForTest as reset } from '../extensions/pibash/index.ts';

let tool, shutdown;
register({ registerTool(value) { tool = value; }, on(name, handler) {
  if (name === 'session_shutdown') shutdown = handler;
} });
const samples = { cold: [], reuse: [] };
try {
  for (let round = 0; round < 6; round++) {
    for (const mode of round % 2 ? ['reuse', 'cold'] : ['cold', 'reuse']) {
      reset();
      const start = performance.now();
      for (let i = 0; i < 50; i++) {
        if (mode === 'cold') reset();
        const result = await tool.execute('bench', { command: 'true', waitMs: 5000 });
        if (result.isError) throw new Error(result.content[0].text);
      }
      samples[mode].push(Math.round((performance.now() - start) * 100) / 100);
    }
  }
  console.log(JSON.stringify({ commandsPerSample: 50, milliseconds: samples }));
} finally { shutdown?.(); reset(); }
