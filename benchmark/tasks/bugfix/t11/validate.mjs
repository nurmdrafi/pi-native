import { spawnSync } from 'node:child_process';
const cwd = process.argv[2];
const checks = [
  ['tests-green', ['--test']],
  ['cache-contract', ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { createCache } from './src/cache.js';
    let time = 0;
    const cache = createCache({ ttl: 2, now: () => time });
    cache.set('a', undefined);
    assert.equal(cache.has('a'), true);
    time = 2;
    assert.equal(cache.delete('a'), false);
    cache.set('b', 0);
    assert.equal(cache.has('b'), true);
    time = 4;
    assert.equal(cache.has('b'), false);
    assert.equal(cache.delete('b'), false);
    for (const ttl of [-Infinity, Infinity, NaN, -1, '1', null])
      assert.throws(() => createCache({ ttl, now: () => time }), RangeError);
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
