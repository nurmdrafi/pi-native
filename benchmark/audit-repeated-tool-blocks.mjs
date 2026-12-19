import { readFileSync } from 'node:fs';
import { repeatedToolBlocks } from './lib/repeated-tool-blocks.mjs';
const path = process.argv[2];
if (!path) throw new Error('Pass a Pi results JSONL path');
const jsonl = file => readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
const rows = jsonl(path).filter(r => r.event === 'result' && r.arm === 'pi-wrapper');
const results = rows.map(row => {
  const previous = [];
  let outputBytes = 0, repeatedBytes = 0, blocks = 0;
  for (const event of jsonl(row.runDir + '/events.jsonl')) {
    if (event.type !== 'tool_execution_end' || event.toolName !== 'superbash' || event.isError) continue;
    const text = (event.result?.content ?? []).filter(x => x.type === 'text').map(x => x.text).join('\n');
    outputBytes += Buffer.byteLength(text);
    const matches = repeatedToolBlocks(text, previous);
    repeatedBytes += matches.reduce((sum, m) => sum + m.bytes, 0);
    blocks += matches.length;
    previous.push(text);
  }
  return { task: row.task, trial: row.trial, outputBytes, repeatedBytes, blocks };
});
console.log(JSON.stringify({ condition: 'Successful tool output only, exact consecutive lines, at least 4 lines and 200 bytes. Upper bound before reference markers. No runtime changes.',
  totals: results.reduce((a, r) => ({ outputBytes: a.outputBytes + r.outputBytes, repeatedBytes: a.repeatedBytes + r.repeatedBytes, blocks: a.blocks + r.blocks }), { outputBytes: 0, repeatedBytes: 0, blocks: 0 }), results }, null, 2));
