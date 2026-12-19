import { spawnSync } from 'node:child_process';
const cwd = process.argv[2];
const checks = [
  ['tests-green', ['--test']],
  ['exact-boundaries', ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { parseAmount } from './src/amount.js';
    assert.equal(parseAmount('90071992547409.91'), Number.MAX_SAFE_INTEGER);
    assert.equal(parseAmount('90071992547409.90'), Number.MAX_SAFE_INTEGER - 1);
    assert.throws(() => parseAmount('90071992547409.92'), RangeError);
    assert.throws(() => parseAmount('90071992547409.911'), RangeError);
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
