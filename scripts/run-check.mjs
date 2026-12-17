import { spawnSync } from 'node:child_process';
import { mkdtemp, open, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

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
  const label = basename(command);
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

try {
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
