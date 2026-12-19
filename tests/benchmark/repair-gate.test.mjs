import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { evaluateRepair, isTestPath } from '../../benchmark/lib/repair-gate.mjs';

function fixture(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'repair-gate-'));
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr); return r.stdout.trim();
  };
  mkdirSync(join(dir, 'src')); mkdirSync(join(dir, 'tests'));
  writeFileSync(join(dir, 'src/a.py'), 'value = 0\n');
  writeFileSync(join(dir, 'tests/test_a.py'), 'assert value == 1\n');
  git('init', '-q'); git('add', '.'); git('-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '-qm', 'baseline');
  const baseCommit = git('rev-parse', 'HEAD');
  const run = (verify, cliStatus = 0) => evaluateRepair({ workdir: dir, baseCommit, cliStatus,
    requirePatch: true, isSource: p => p.startsWith('src/') && p.endsWith('.py'), verify });
  fn(dir, run); // Temporary Git fixtures are retained for inspection.

}
test('successful CLI without a source patch fails before verification', () => fixture((dir, run) => {
  const result = run(() => { throw Error('must not verify'); });
  assert.equal(result.pass, false); assert.equal(result.checks[2].pass, false);
}));
test('independent verifier failure rejects a source patch', () => fixture((dir, run) => {
  writeFileSync(join(dir, 'src/a.py'), 'value = 1\n');
  const result = run(patch => { assert.match(patch, /value = 1/); return { pass: false }; });
  assert.equal(result.pass, false); assert.equal(result.checks.at(-1).name, 'original-verifier');
}));
test('protected test changes fail even with a source patch', () => fixture((dir, run) => {
  writeFileSync(join(dir, 'src/a.py'), 'value = 1\n');
  writeFileSync(join(dir, 'tests/test_a.py'), 'assert True\n');
  const result = run(() => ({ pass: true }));
  assert.equal(result.pass, false); assert.deepEqual(result.checks[1].violations, ['tests/test_a.py']);
  assert.equal(isTestPath('sympy/core/tests/test_a.py'), true);
}));
test('verified source patch passes', () => fixture((dir, run) => {
  writeFileSync(join(dir, 'src/a.py'), 'value = 1\n');
  assert.equal(run(() => ({ pass: true })).pass, true);
  assert.equal(run(() => ({ pass: true }), 1).pass, false);
}));
test('new protected files cannot satisfy a repair', () => fixture((dir, run) => {
  writeFileSync(join(dir, 'tests/test_new.py'), 'assert True\n');
  assert.equal(run(() => ({ pass: true })).checks[1].pass, false);
  assert.equal(isTestPath('sympy/conftest.py'), true);
}));
test('new source files are included in the candidate patch', () => fixture((dir, run) => {
  writeFileSync(join(dir, 'src/new.py'), 'value = 1\n');
  const result = run(patch => { assert.match(patch, /src\/new.py/); return { pass: true }; });
  assert.equal(result.pass, true);
}));
