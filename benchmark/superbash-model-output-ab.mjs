#!/usr/bin/env node
// Compare the model-facing Pi tool results from two release binaries.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const [oldBinary, newBinary] = process.argv.slice(2);
if (!oldBinary || !newBinary) throw new Error('Pass baseline and updated binary paths');
const binaries = [oldBinary, newBinary].map(path => resolve(path));
// Fixed, synthetic commands need no provider credentials or user settings.
for (const key of Object.keys(process.env)) delete process.env[key];
const scratch = mkdtempSync('/private/tmp/superbash-model-ab-');
Object.assign(process.env, { PATH: '/usr/bin:/bin', HOME: scratch, TMPDIR: scratch });
const { default: register, __resetDaemonForTest } = await import('../extensions/superbash/index.ts');
const { estimateTokens } = await import('@earendil-works/pi-coding-agent');
const fixtures = [
  { command: 'seq 1 5000', expected: Array.from({ length: 5000 }, (_, i) => `${i + 1}\n`).join('') },
  { command: 'i=0; while [ $i -lt 300 ]; do printf "progress ready\\n"; i=$((i+1)); done',
    expected: 'progress ready\n'.repeat(300) },
];
const results = [];
for (const fixture of fixtures) {
  const variants = {};
  for (const [index, binary] of binaries.entries()) {
    process.env.SUPERBASH_BIN = binary;
    let tool;
    let recovery;
    register({ registerTool(value) { tool = value; }, on() {} });
    try {
      const result = await tool.execute('fixture', { command: fixture.command }, undefined, undefined, { cwd: process.cwd() });
      recovery = result.details?.fullOutputPath;
      assert.ok(recovery);
      assert.equal(dirname(resolve(recovery)), scratch);
      assert.equal(readFileSync(recovery, 'utf8'), fixture.expected);
      assert.equal(result.structuredContent.output, fixture.expected);
      const content = result.content;
      const normalized = content.map(block => block.type === 'text'
        ? { ...block, text: block.text.replaceAll(recovery, '<recovery>') } : block);
      variants[index === 0 ? 'old' : 'new'] = {
        text_bytes: Buffer.byteLength(content.map(block => block.type === 'text' ? block.text : '').join('\n')),
        normalized_text_bytes: Buffer.byteLength(normalized.map(block => block.type === 'text' ? block.text : '').join('\n')),
        estimated_tokens: estimateTokens({ role: 'toolResult', content: normalized }),
        recovery_matches: true,
      };
    } finally {
      __resetDaemonForTest();
      if (recovery && dirname(resolve(recovery)) === scratch) unlinkSync(recovery);
    }
  }
  results.push({ command: fixture.command, raw_bytes: Buffer.byteLength(fixture.expected), variants });
}
rmdirSync(scratch);
console.log(JSON.stringify({ note: 'Pi character-based token estimate, with recovery paths normalized', results }, null, 2));
