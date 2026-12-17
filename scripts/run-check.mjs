import { spawnSync } from 'node:child_process';
import { mkdtemp, open, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// An allowlisted label is enough to distinguish receipts. Never print arbitrary
// script names, flags, environment assignments, arguments or file paths.
export function checkLabel(command, args) {
  const name = basename(command);
  const scripts = new Set(['test', 'typecheck', 'lint', 'build', 'check']);
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(name)) {
    const script = args[0] === 'run' ? args[1] : args[0];
    const family = typeof script === 'string' ? script.split(':', 1)[0] : '';
    if (scripts.has(family)) return name + ' (' + family + ')';
  }
  if (name === 'node' && (args[0] === '--test' || args[0]?.startsWith('--test='))) return 'node (test)';
  if (name === 'node' && args[0] && basename(args[0]) === 'tsc') return 'node (typecheck)';
  const separator = args.indexOf('--');
  const options = separator < 0 ? args : args.slice(0, separator);
  if (name === 'git' && args[0] === 'diff' && options.includes('--check')) return 'git (diff check)';
  return name;
}

async function run(command, args, keepLog) {
  const directory = await mkdtemp(join(tmpdir(), 'pi-check-'));
  const path = join(directory, 'output.log');
  const log = await open(path, 'wx', 0o600);
  let result;
  try {
    result = spawnSync(command, args, { stdio: ['inherit', log.fd, log.fd] });
    if (result.error) await log.writeFile(`${result.error.message}\n`);
  } finally {
    await log.close();
  }
  const label = checkLabel(command, args);
  if (result.status === 0) {
    if (keepLog) {
      console.log(`PASS ${label}\nLog: ${path}`);
    } else {
      await unlink(path);
      await rmdir(directory);
      console.log(`PASS ${label}`);
    }
    return 0;
  }
  const reason = result.signal ?? result.error?.code ?? `exit ${result.status}`;
  console.error(`FAIL ${label} (${reason})\nLog: ${path}`);
  return result.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) try {
  const argv = process.argv.slice(2);
  const keepLog = argv[0] === '--keep-log';
  if (keepLog) argv.shift();
  if (argv[0] === '--') argv.shift();
  const [command, ...args] = argv;
  if (!command) throw new Error('Usage: node scripts/run-check.mjs [--keep-log] [--] <command> [args...]');
  process.exitCode = await run(command, args, keepLog);
} catch (error) {
  console.error(`run-check: ${error.message}`);
  process.exitCode = 1;
}
