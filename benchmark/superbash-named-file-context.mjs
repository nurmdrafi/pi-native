// Offline estimate of the broad-inspection recovery seen in Luna Medium refactor/t1.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { estimateTokens } from '@earendil-works/pi-coding-agent';
import register, { __resetDaemonForTest } from '../extensions/superbash/index.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'pi-named-file-'));
const src = join(cwd, 'src');
mkdirSync(src);
const previousTmp = process.env.TMPDIR;
const previousBinary = process.env.SUPERBASH_BIN;
process.env.TMPDIR = cwd;
process.env.SUPERBASH_BIN = process.argv[2] ?? join(root, 'bin/superbash');
let shell;
register({ on() {}, registerTool(tool) { shell = tool; } });
const fixture = join(root, 'benchmark/tasks/refactor/t1/fixture/src');
const names = ['a-generated.js', 'prices.js', 'prices.test.js', 'z-generated.js'];
try {
  for (const name of names) {
    const text = name.includes('generated')
      ? Array.from({ length: 240 }, (_, i) => `// unrelated generated entry ${i}: tax metadata\n`).join('')
      : readFileSync(join(fixture, name), 'utf8');
    writeFileSync(join(src, name), text);
  }
  async function run(command) {
    const result = await shell.execute('fixture', { command }, undefined, undefined, { cwd });
    assert.equal(result.structuredContent.exit_code, 0);
    return result.content.map(part => part.text).join('\n');
  }
  const broad = await run('cat src/*.js');
  const focused = await run('cat src/prices.js src/prices.test.js');
  const expected = ['prices.js', 'prices.test.js'].map(name => readFileSync(join(src, name), 'utf8')).join('');
  assert.ok(broad.includes('[Full output:'), 'broad read must require recovery');
  assert.ok(!broad.includes(expected), 'broad preview must omit the requested files');
  assert.equal(focused.trimEnd(), expected.trimEnd());
  assert.ok(shell.promptGuidelines.some(line => line.includes('Read named files directly first')));
  const tokens = text => estimateTokens({ role: 'user', content: text, timestamp: 0 });
  const before = broad + '\n' + focused;
  const oldGuidance = 'For edits, read relevant source and tests together. Check and run relevant tests in the same call.';
  const newGuidance = shell.promptGuidelines.find(line => line.includes('Read named files directly first'));
  const guidanceDelta = tokens(newGuidance) - tokens(oldGuidance);
  console.log(JSON.stringify({
    baseline: { calls: 2, bytes: Buffer.byteLength(before), estimatedTokens: tokens(before) },
    focused: { calls: 1, bytes: Buffer.byteLength(focused), estimatedTokens: tokens(focused) },
    guidanceEstimatedTokenDelta: guidanceDelta,
    potentialNetEstimatedTokenReduction: tokens(before) - tokens(focused) - guidanceDelta,
    requestedContentMatches: true,
    note: 'Synthetic unrelated files; estimates exclude tool-call and message framing tokens. Guidance delta counted once.',
  }, null, 2));
} finally {
  __resetDaemonForTest();
  if (previousTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = previousTmp;
  if (previousBinary === undefined) delete process.env.SUPERBASH_BIN; else process.env.SUPERBASH_BIN = previousBinary;
  for (const name of readdirSync(src)) unlinkSync(join(src, name));
  rmdirSync(src);
  for (const name of readdirSync(cwd)) unlinkSync(join(cwd, name));
  rmdirSync(cwd);
}
