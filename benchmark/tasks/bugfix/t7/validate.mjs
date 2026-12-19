import { spawnSync } from 'node:child_process';

const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
delete env.NODE_TEST_WORKER_ID;
const result = spawnSync(process.execPath, ['--test'], { cwd: process.argv[2], encoding: 'utf8', env });
const pass = result.status === 0;
console.log(JSON.stringify({ pass, checks: [{ name: 'tests-green', pass }] }));
process.exitCode = pass ? 0 : 1;
