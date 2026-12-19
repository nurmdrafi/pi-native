import { spawnSync } from 'node:child_process';
const cwd = process.argv[2];
const checks = [
  ['tests-green', ['--test']],
  ['exact-duration', ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { parseDuration } from './src/duration.js';
    assert.equal(parseDuration('9007199254740.991s'), Number.MAX_SAFE_INTEGER);
    assert.equal(parseDuration('0.00005min'), 3);
    for (const s of ['9007199254740.992s', '9007199254740.9911s', '0.00001ms'])
      assert.throws(() => parseDuration(s), RangeError);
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
