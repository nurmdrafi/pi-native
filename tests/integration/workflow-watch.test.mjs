import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cli = fileURLToPath(new URL('../../scripts/workflow.mjs', import.meta.url));
function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'pi-watch-workflow-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const cache = join(home, '.cache', 'harness-watch');
  const ledger = join(cache, 'tasks.ndjson');
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], {
    cwd: home, encoding: 'utf8', env: { ...process.env, PI_CODING_AGENT_DIR: home },
  });
  return { cache, ledger, run };
}

test('backlog folds latest task states and prints only fixed labels and counts', (t) => {
  const { cache, ledger, run } = fixture(t);
  mkdirSync(cache, { recursive: true });
  const row = (key, kind, status) => ({ key, class: kind, status, shape: 'private command', note: 'private notes' });
  const original = [
    row('one', 'misfire', 'open'), row('two', 'rule-gap', 'open'), row('two', 'rule-gap', 'fixed'),
    row('three', 'rule-gap', 'fixed'), row('three', 'rule-gap', 'open'), row('four', 'private label', 'open'),
  ].map((entry) => JSON.stringify(entry)).join('\n') + '\n';
  writeFileSync(ledger, original);
  writeFileSync(join(cache, 'events.ndjson'), 'invalid and not needed');
  const result = run('watch', 'backlog');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /3 open task\(s\) \| last ledger write/);
  for (const label of ['rule-gap', 'misfire', 'other']) assert.ok(result.stdout.includes(label + ': 1'));
  assert.doesNotMatch(result.stdout, /private label|private command|private notes/);
  assert.equal(readFileSync(ledger, 'utf8'), original);
  assert.ok(!existsSync(join(cache, 'state.json')));
  assert.equal(run('--agent', 'watch', 'backlog').status, 2);
  assert.equal(run('--agent', 'catalog', 'watch').status, 2);
});

test('large valid history is folded without exposing contents', (t) => {
  const { cache, ledger, run } = fixture(t);
  mkdirSync(cache, { recursive: true });
  const row = JSON.stringify({ key: 'shared', class: 'lesson', status: 'open', note: 'private ' + 'অ'.repeat(240) }) + '\n';
  const original = row.repeat(4000) + JSON.stringify({ key: 'shared', class: 'lesson', status: 'fixed' }) + '\n';
  assert.ok(Buffer.byteLength(original) > 2 * 1024 * 1024);
  writeFileSync(ledger, original);
  const result = run('watch', 'backlog');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /0 open task/);
  assert.doesNotMatch(result.stdout, /private/);
  assert.equal(readFileSync(ledger, 'utf8'), original);
});

test('missing, malformed, oversized and symlinked ledgers are not reported as an empty backlog', (t) => {
  const { cache, ledger, run } = fixture(t);
  const missing = run('watch', 'backlog');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /No saved.*ledger/);
  assert.ok(!existsSync(cache));
  mkdirSync(cache, { recursive: true });
  writeFileSync(ledger, '{"key":');
  assert.match(run('watch', 'backlog').stderr, /incomplete or invalid record/);
  writeFileSync(ledger, 'x'.repeat(2 * 1024 * 1024 + 1));
  assert.match(run('watch', 'backlog').stderr, /2 MiB read limit/);
  rmSync(ledger);
  writeFileSync(join(cache, 'fixture'), 'private body');
  symlinkSync(join(cache, 'fixture'), ledger);
  const linked = run('watch', 'backlog');
  assert.equal(linked.status, 1);
  assert.doesNotMatch(linked.stderr, /private body/);
  assert.equal(run('watch', 'backlog', '--harvest').status, 2);
});
