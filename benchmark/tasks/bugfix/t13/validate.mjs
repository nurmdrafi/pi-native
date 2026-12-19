import { spawnSync } from 'node:child_process';
const cwd = process.argv[2];
const checks = [
  ['tests-green', ['--test']],
  ['lookup-contract', ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { lookup } from './src/catalog.js';
    const items = Object.freeze([Object.freeze({ id: '1', value: 'first' }),
      Object.freeze({ id: 1 }), Object.freeze({ id: '1', value: 'last' })]);
    assert.equal(lookup(items, '1'), items[0]);
    assert.equal(lookup(items, 1), items[1]);
    assert.equal(lookup(items, true), undefined);
  `]],
].map(([name, args]) => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_TEST_WORKER_ID;
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env, timeout: 5000 });
  return { name, pass: result.status === 0 };
});
const pass = checks.every(check => check.pass);
console.log(JSON.stringify({ pass, checks }));
process.exitCode = pass ? 0 : 1;
