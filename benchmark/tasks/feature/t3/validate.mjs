import { spawnSync } from 'node:child_process';

const cwd = process.argv[2];
if (!cwd) throw new Error('Expected a fixture work directory');
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
delete env.NODE_TEST_WORKER_ID;
const result = spawnSync(process.execPath, ['--test'], { cwd, env, encoding: 'utf8' });
const pass = result.status === 0;
console.log(JSON.stringify({ pass, checks: [{ name: 'tests-green', pass }] }));
process.exitCode = pass ? 0 : 1;
