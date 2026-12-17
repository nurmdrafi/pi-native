// Real local TypeScript compiler; synthetic files and setup progress only.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

assert.equal(process.argv.length, 4, 'Usage: node benchmark/pibash-tsc-preview.mjs BEFORE AFTER');
const cwd = mkdtempSync(join(tmpdir(), 'pi-tsc-preview-'));
const compiler = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
const node = quote(process.execPath);
const command = node + ' setup.mjs && ' + node + ' ' + quote(compiler) +
  ' --project tsconfig.json --pretty false --listFiles';
const diagnostic = 'src/first-error.ts(1,14): error TS2322';
function check(binary) {
  const result = spawnSync(binary, ['--cwd', cwd, '--timeout', '10', '--command', command], {
    cwd, env: { ...process.env, TMPDIR: cwd, NODE_OPTIONS: '', NO_COLOR: '1' },
    encoding: 'utf8', timeout: 12_000,
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const row = JSON.parse(result.stdout);
  assert.equal(row.ok, true);
  assert.equal(row.exit_code, 1);
  assert.match(row.text, /\[Full output: .+\]/);
  const raw = readFileSync(row.fullOutputPath, 'utf8');
  assert.ok(raw.includes(diagnostic));
  const previewBytes = Buffer.byteLength(row.text);
  assert.ok(previewBytes + Buffer.byteLength("\n\nCommand exited with code 1") <= 2048);
  return { raw, metrics: { previewBytes, diagnostic: row.text.includes(diagnostic),
    strategy: row.compression?.strategy, exit: row.exit_code, savedBytes: Buffer.byteLength(raw) } };
}

try {
  mkdirSync(join(cwd, 'src'));
  writeFileSync(join(cwd, 'setup.mjs'), 'for (let i = 0; i < 180; i++) console.log("Prepared package " + i);\n');
  writeFileSync(join(cwd, 'src/first-error.ts'), 'export const invalid: string = 42;\n');
  for (let i = 0; i < 180; i++) {
    writeFileSync(join(cwd, 'src', 'module-' + i + '.ts'), 'export const valid = 42;\n');
  }
  writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { noEmit: true, skipLibCheck: true, types: [] }, include: ['src'],
  }));
  const [before, after] = process.argv.slice(2).map(path => check(resolve(path)));
  console.log(JSON.stringify({ before: before.metrics, after: after.metrics }, null, 2));
  assert.equal(before.metrics.diagnostic, false);
  assert.equal(after.metrics.diagnostic, true);
  assert.equal(after.metrics.strategy, 'error-priority');
  assert.equal(after.raw, before.raw);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
