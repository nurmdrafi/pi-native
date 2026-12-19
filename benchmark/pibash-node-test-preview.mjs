// Compare two trusted local binaries on real Node TAP output, offline.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const nonRegression = process.argv[4] === '--non-regression';
assert.ok(process.argv.length === 4 || (process.argv.length === 5 && nonRegression),
  'Usage: node benchmark/pibash-node-test-preview.mjs BEFORE AFTER [--non-regression]');
const cwd = mkdtempSync(join(tmpdir(), 'pi-node-preview-'));
const quote = word => "'" + word.replaceAll("'", "'\\''") + "'";
const command = quote(process.execPath) + ' --test --test-reporter=tap noisy.test.mjs';
const description = 'midstream suite regression';
const diagnostic = 'central assertion detail';
const check = binary => {
  const result = spawnSync(binary, ['--cwd', cwd, '--timeout', '8', '--command', command], {
    cwd, env: { ...process.env, TMPDIR: cwd, NODE_OPTIONS: '', NO_COLOR: '1' },
    encoding: 'utf8', timeout: 10_000,
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const row = JSON.parse(result.stdout);
  assert.equal(row.ok, true);
  assert.equal(row.exit_code, 1);
  assert.match(row.text, /\[Full output: .+\]/);
  const metrics = {
    strategy: row.compression.strategy,
    previewBytes: Buffer.byteLength(row.text),
    namedFailure: row.text.includes(description),
    assertion: row.text.includes(diagnostic),
    exit: row.exit_code,
  };
  assert.ok(metrics.previewBytes <= 2048);
  const raw = readFileSync(row.fullOutputPath, 'utf8');
  assert.ok(raw.includes(description) && raw.includes(diagnostic));
  assert.match(raw, /^# fail 1$/m);
  // TAP includes measured durations, so normalize timings for comparison.
  return { metrics, raw: raw.replace(/duration_ms: [^\r\n]+/g, 'duration_ms: _')
    .replace(/^# duration_ms .+$/gm, '# duration_ms _') };
};

try {
  const source = [
    'import test from "node:test";',
    'import assert from "node:assert/strict";',
    ...Array.from({ length: 70 }, (_, i) => 'test("early check ' + i + '", () => {});'),
    'test(' + JSON.stringify(description) + ', () => assert.equal(10, 20, ' +
      JSON.stringify(diagnostic) + '));',
    ...Array.from({ length: 70 }, (_, i) => 'test("later check ' + i + '", () => {});'),
  ];
  writeFileSync(join(cwd, 'noisy.test.mjs'), source.join('\n') + '\n');
  const [before, after] = process.argv.slice(2, 4).map(path => check(resolve(path)));
  assert.equal(after.metrics.strategy, 'error-priority');
  if (nonRegression) {
    assert.ok(!before.metrics.namedFailure || after.metrics.namedFailure);
    assert.ok(!before.metrics.assertion || after.metrics.assertion);
  } else {
    assert.ok(!before.metrics.namedFailure && !before.metrics.assertion);
  }
  assert.ok(after.metrics.namedFailure && after.metrics.assertion);
  assert.equal(after.raw, before.raw, 'full diagnostics unchanged except Node timing');
  console.log(JSON.stringify({ before: before.metrics, after: after.metrics }, null, 2));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
