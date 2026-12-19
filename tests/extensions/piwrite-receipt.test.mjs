import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import register from '../../extensions/piwrite/index.ts';

test('write success requires a matching path, byte count and exit status', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'piwrite-receipt-'));
  const shim = join(dir, 'writer.cjs'), target = join(dir, 'target');
  const previousBin = process.env.PI_WRITE_BIN, previousMode = process.env.PIWRITE_RECEIPT_TEST_MODE;
  writeFileSync(shim, `#!${process.execPath}\n` + `
const fs = require('node:fs');
const path = process.argv[3];
const chunks = [];
process.stdin.on('data', chunk => chunks.push(chunk));
process.stdin.on('end', () => {
  const body = Buffer.concat(chunks);
  fs.appendFileSync(path + '.attempts', 'x');
  fs.writeFileSync(path, body);
  const mode = process.env.PIWRITE_RECEIPT_TEST_MODE;
  console.log(JSON.stringify({ ok: true, path: mode === 'path' ? 'wrong' : path,
    bytes: mode === 'bytes' ? 0 : body.length }));
  if (mode === 'exit') process.exitCode = 1;
});
`, { mode: 0o700 });
  process.env.PI_WRITE_BIN = shim;
  let tool;
  register({ registerTool(value) { tool = value; } });
  try {
    const run = () => tool.execute('write', { path: target, content: 'café' }, undefined, undefined, { cwd: dir });
    for (const mode of ['path', 'bytes', 'exit']) {
      process.env.PIWRITE_RECEIPT_TEST_MODE = mode;
      await assert.rejects(run(), /write outcome unknown.*Check file contents/);
    }
    process.env.PIWRITE_RECEIPT_TEST_MODE = 'valid';
    assert.match((await run()).content[0].text, /Successfully wrote/);
    assert.equal(readFileSync(target, 'utf8'), 'café');
    assert.equal(readFileSync(target + '.attempts', 'utf8'), 'xxxx');
  } finally {
    if (previousBin === undefined) delete process.env.PI_WRITE_BIN; else process.env.PI_WRITE_BIN = previousBin;
    if (previousMode === undefined) delete process.env.PIWRITE_RECEIPT_TEST_MODE; else process.env.PIWRITE_RECEIPT_TEST_MODE = previousMode;
    for (const file of [shim, target, target + '.attempts']) { try { unlinkSync(file); } catch {} }
    rmdirSync(dir);
  }
});
