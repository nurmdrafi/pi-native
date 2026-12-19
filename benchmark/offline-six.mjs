#!/usr/bin/env node
// Six credential-free local profiles using freshly built wrapper tools.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const details = process.argv.includes('--details');
const release = join(root, 'rust-tools/target/release');
const env = { ...process.env, PI_OFFLINE: '1', PI_SKIP_VERSION_CHECK: '1',
  npm_config_offline: 'true', npm_config_logs_max: '0', SUPERBASH_BIN: join(release, 'superbash'),
  PI_READ_BIN: join(release, 'piread'), PI_EDIT_BIN: join(release, 'piedit') };

function run(command, args, cwd = root) {
  return spawnSync(command, args, { cwd, env, encoding: 'utf8', timeout: 180_000,
    maxBuffer: 8 * 1024 * 1024 });
}

const build = run('cargo', ['build', '--offline', '--locked', '--release', '-p', 'superbash', '-p', 'piread', '-p', 'piedit',
  '--target-dir', join(root, 'rust-tools/target')], join(root, 'rust-tools'));
if (build.status !== 0) {
  console.error(build.stderr || build.error?.message || 'Offline native tool build failed');
  process.exit(1);
}
if (details) {
  const binaries = Object.fromEntries(['superbash', 'piread', 'piedit'].map(name =>
    [name, createHash('sha256').update(readFileSync(join(release, name))).digest('hex')]));
  console.log(JSON.stringify({ event: 'build', binaries, measurement: 'offline, no provider tokens' }));
}
const profiles = [
  ['startup', ['tests/tools/bench/startup-prefix.mjs']],
  ['visible', ['tests/tools/bench/model-visible-baseline.mjs', '--compare']],
  ['edit', ['benchmark/edit-recovery/bench.mjs', '12']],
  ['search', ['benchmark/superbash-search-recovery.mjs']],
  ['read', ['benchmark/workflow-read-replay.mjs', env.PI_READ_BIN]],
  ['patch', ['benchmark/workflow-patch-replay.mjs']],
];
for (const [profile, args] of profiles) {
  const start = performance.now();
  const result = run(process.execPath, args);
  const pass = result.status === 0;
  console.log(JSON.stringify({ profile, pass, elapsedMs: Math.round(performance.now() - start),
    ...(details ? { stdout: result.stdout ?? '', stderr: result.stderr ?? '' } : {}) }));
  if (!pass) {
    process.exitCode = 1;
    console.error((result.error?.message || result.stderr || result.stdout || 'Profile failed').slice(-3000));
  }
}
