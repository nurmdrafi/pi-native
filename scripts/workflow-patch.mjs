import { spawn } from 'node:child_process';

import { validPatch } from './workflow-patch-input.mjs';

const cap = 4096;
const [scope, path, ...rest] = process.argv.slice(2);
if (rest.length || !validPatch(scope, path)) {
  console.error('Usage: review patch staged|unstaged PATH');
  process.exit(2);
}
const args = ['--no-pager', '--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false',
  'diff', '--patch', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '--relative',
  '--submodule=short', '--ignore-submodules=none', ...(scope === 'staged' ? ['--cached'] : []), '--', path];

const git = spawn('git', args, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000, killSignal: 'SIGKILL' });
const chunks = [];
let bytes = 0;
let clipped = false;
git.stdout.on('data', (data) => {
  if (clipped) return;
  const kept = data.subarray(0, cap - bytes);
  chunks.push(kept);
  bytes += kept.length;
  if (kept.length !== data.length) {
    clipped = true;
    git.kill('SIGKILL');
  }
});

const fail = () => {
  console.error('Could not read the focused Git patch. Check that Git is installed and the current directory is in the intended worktree.');
  process.exitCode = 1;
};
let spawnFailed = false;
git.once('error', () => { spawnFailed = true; fail(); });
git.once('close', (code, signal) => {
  if (spawnFailed) return;
  if (code !== 0 && !(clipped && signal === 'SIGKILL')) return fail();
  const output = new TextDecoder().decode(Buffer.concat(chunks), { stream: clipped });
  if (!output) return console.log('No ' + scope + ' tracked diff for this path. Untracked files are not shown.');
  if (!clipped) return process.stdout.write(output);
  const lastLine = output.lastIndexOf('\n');
  console.log('Partial patch preview (first 4096 bytes at most). Use the full Git diff for final review.');
  process.stdout.write(lastLine < 0 ? '' : output.slice(0, lastLine + 1));
});
