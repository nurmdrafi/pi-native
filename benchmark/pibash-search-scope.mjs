// Offline comparison: find the matching files, not every matching line.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const binary = process.argv[2] ? resolve(process.argv[2])
  : fileURLToPath(new URL('../bin/pibash', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'pi-search-scope-'));
const paths = Array.from({ length: 6 }, (_, i) => 'src/component-' + (i + 1) + '.js');

function search(args) {
  const result = spawnSync(binary, ['--cwd', cwd, '--timeout', '5',
    '--command', 'rg --no-config --color never --sort path ' + args],
  { encoding: 'utf8', timeout: 7000, env: { ...process.env, TMPDIR: cwd } });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const row = JSON.parse(result.stdout);
  assert.equal(row.ok, true);
  // The extension sends text as its visible preview; structured_output is separate.
  assert.equal(typeof row.text, 'string');
  return { exit: row.exit_code, text: row.text };
}

try {
  mkdirSync(join(cwd, 'src'));
  for (const path of paths) writeFileSync(join(cwd, path),
    Array.from({ length: 48 }, (_, i) => 'const MATCH_' + i + ' = "synthetic search evidence";').join('\n') + '\n');
  writeFileSync(join(cwd, 'src/unrelated.js'), 'const unrelated = 0;\n');
  const full = search('-n -F MATCH_ src');
  const compact = search('-l -F MATCH_ src');
  assert.equal(full.exit, 0);
  assert.equal(compact.exit, 0);
  const exact = spawnSync('rg', ['--no-config', '--color', 'never', '--sort', 'path', '-n', '-F', 'MATCH_', 'src'],
    { cwd, encoding: 'utf8', timeout: 5000 });
  assert.equal(exact.status, 0, exact.stderr || exact.error?.message);
  const lines = exact.stdout.trim().split('\n');
  assert.deepEqual([...new Set(lines.map(line => line.split(':')[0]))], paths);
  assert.deepEqual(compact.text.trim().split('\n'), paths);
  for (const flags of ['-n', '-l']) assert.equal(search(flags + ' -F NOT_IN_FIXTURE src').exit, 1);
  assert.ok(Buffer.byteLength(compact.text) < Buffer.byteLength(full.text));
  console.log(JSON.stringify({
    files: paths.length, matches: lines.length,
    fullPreviewBytes: Buffer.byteLength(full.text), fileListPreviewBytes: Buffer.byteLength(compact.text),
    sameFiles: true, missingMatchExitCode: 1,
  }));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
