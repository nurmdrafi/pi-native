#!/usr/bin/env node
// Six credential-free local profiles. Build only the wrapper's shell tool.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const env = { ...process.env, PI_OFFLINE: '1', PI_SKIP_VERSION_CHECK: '1',
  npm_config_offline: 'true', PI_BASH_BIN: join(root, 'rust-tools/target/release/pibash') };

function run(command, args, cwd = root) {
  return spawnSync(command, args, { cwd, env, encoding: 'utf8', timeout: 180_000,
    maxBuffer: 8 * 1024 * 1024 });
}

const build = run('cargo', ['build', '--offline', '--locked', '--release', '-p', 'pibash',
  '--target-dir', join(root, 'rust-tools/target')], join(root, 'rust-tools'));
if (build.status !== 0) {
  console.error(build.stderr || build.error?.message || 'Offline pibash build failed');
  process.exit(1);
}
const profiles = [
  ['startup', ['tests/tools/bench/startup-prefix.mjs']],
  ['visible', ['tests/tools/bench/model-visible-baseline.mjs', '--compare']],
  ['edit', ['benchmark/edit-recovery/bench.mjs', '12']],
  ['search', ['benchmark/pibash-search-recovery.mjs']],
  ['read', ['benchmark/workflow-read-replay.mjs']],
  ['patch', ['benchmark/workflow-patch-replay.mjs']],
];
for (const [profile, args] of profiles) {
  const start = performance.now();
  const result = run(process.execPath, args);
  const pass = result.status === 0;
  console.log(JSON.stringify({ profile, pass, elapsedMs: Math.round(performance.now() - start) }));
  if (!pass) {
    process.exitCode = 1;
    console.error((result.error?.message || result.stderr || result.stdout || 'Profile failed').slice(-3000));
  }
}
