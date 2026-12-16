import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('../../benchmark/piread-window-ab.mjs', import.meta.url));
const launch = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', timeout: 15_000 });

function stub(root, key, tail = '') {
  const path = join(root, `${key}.mjs`);
  writeFileSync(path, `#!${process.execPath}
import { createInterface } from 'node:readline';
import { appendFileSync } from 'node:fs';
for await (const line of createInterface({ input: process.stdin })) {
  const { id, offset, path } = JSON.parse(line);
  appendFileSync(${JSON.stringify(join(root, 'order.jsonl'))}, JSON.stringify({ arm: ${JSON.stringify(key)}, id, path }) + "\\n");
  const response = JSON.stringify({ id, ok: offset !== 250000, content: 'fixture' });
  process.stdout.write(response + ${JSON.stringify(tail)} + "\\n");
}
`, { mode: 0o755 });
  return path;
}

test('local A/B reports bytes and medians only when every raw reply matches', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ab-regression-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const a = stub(root, 'a'), b = stub(root, 'b');
  const result = launch(a, b, '1');
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.exactReplyParity, true);
  assert.equal(output.pairs, 1);
  assert.equal(output.results.length, 8);
  assert.ok(output.results.every(row => row.medianReplyBytes > 0 && row.inputBytes > 0 &&
    row.beforeMs >= 0 && row.afterMs >= 0));
  const log = readFileSync(join(root, 'order.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(log.slice(0, 8).map(row => [row.id, row.arm]),
    [[1, 'a'], [1, 'b'], [2, 'b'], [2, 'a'], [3, 'a'], [3, 'b'], [4, 'b'], [4, 'a']]);
  for (let i = 0; i < log.length; i += 2) assert.equal(log[i].path, log[i + 1].path);
});

test('valid JSON with a different raw byte fails before any timing is reported', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ab-regression-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const a = stub(root, 'a'), b = stub(root, 'b', ' ');
  const result = launch(a, b, '1');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /head, request 1: NDJSON replies differ/);
  assert.equal(result.stdout, '');
});
