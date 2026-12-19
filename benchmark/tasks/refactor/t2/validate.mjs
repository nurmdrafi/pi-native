import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const cwd = process.argv[2];
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
delete env.NODE_TEST_WORKER_ID;
const result = spawnSync(process.execPath, ['--test'], { cwd, encoding: 'utf8', env });
const checks = [{ name: 'tests-green', pass: result.status === 0 }];
const source = name => {
  try { return readFileSync(join(cwd, 'src', name), 'utf8'); } catch { return ''; }
};
checks.push({ name: 'shared-validator', pass: existsSync(join(cwd, 'src/validate.js')) &&
  /export\s+function\s+validateDuration\b/.test(source('validate.js')) });
for (const name of ['seconds.js', 'millis.js']) {
  checks.push({ name: 'delegates-' + name, pass: /from\s+['"]\.\/validate\.js['"]/.test(source(name)) &&
    /validateDuration\s*\(/.test(source(name)) && !/Number\.isFinite/.test(source(name)) });
}
const pass = checks.every(check => check.pass);
console.log(JSON.stringify({ pass, checks }));
process.exitCode = pass ? 0 : 1;
