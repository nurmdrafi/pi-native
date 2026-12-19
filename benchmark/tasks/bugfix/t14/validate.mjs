import { spawnSync } from 'node:child_process';
const cwd = process.argv[2];
const checks = [
  ['tests-green', ['--test']],
  ['date-contract', ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { formatDate } from './src/date.js';
    assert.equal(formatDate(new Date('0000-01-01T00:00:00Z')), '0000-01-01');
    assert.throws(() => formatDate(new Date('-000001-01-01T00:00:00Z')), RangeError);
    assert.throws(() => formatDate(null), TypeError);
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
