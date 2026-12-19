import { spawnSync } from 'node:child_process';
const cwd = process.argv[2];
const checks = [
  ['tests-green', ['--test']],
  ['precision-contract', ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { parseSize } from './src/size.js';
    assert.equal(parseSize('9007199254740991B'), Number.MAX_SAFE_INTEGER);
    assert.equal(parseSize('0.0009765625KiB'), 1);
    assert.equal(parseSize('000.000KB'), 0);
    for (const text of ['9007199254740991.1B', '9007199254740992B', '0.00000000000000000001B', '1KB extra'])
      assert.throws(() => parseSize(text), RangeError);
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
