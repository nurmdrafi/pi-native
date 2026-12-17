import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const opts = { timeout: 8000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' };
const patch = spawnSync('git', ['--no-pager', '--no-optional-locks', '-c', 'core.fsmonitor=false',
  'diff', '--cached', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--'], opts);

if (patch.error || patch.status !== 0) {
  console.error('Staged portability check incomplete: could not read the staged patch within the local limit.');
  process.exit(1);
}
const checker = fileURLToPath(new URL('../../check-portable-diff.mjs', import.meta.url));
const result = spawnSync(process.execPath, [checker], { ...opts, input: patch.stdout });
if (result.status === 1 && result.stderr?.startsWith('Portable diff check: ')) {
  console.error(result.stderr.trim());
  process.exitCode = 1;
} else if (result.error || result.status !== 0) {
  console.error('Staged portability check incomplete: validator failed.');
  process.exitCode = 1;
} else {
  console.log('PASS staged portability (machine-specific home paths).');
}
