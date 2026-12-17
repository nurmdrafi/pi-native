import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [name, ...rest] = process.argv.slice(2);
if (rest.length || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name ?? '') || name.length > 64) {
  console.error('Usage: check skill NAME (one local skills/ directory name).');
  process.exit(2);
}
const root = join(process.cwd(), 'skills');
const dir = join(root, name);
const manifest = join(dir, 'SKILL.md');
try {
  if (!lstatSync(root).isDirectory() || !lstatSync(dir).isDirectory()) {
    throw new Error('Expected a real directory.');
  }
  const file = lstatSync(manifest);
  if (!file.isFile() || file.size > 256 * 1024) throw new Error('Expected a small regular file.');
} catch {
  console.error('Expected a local skills/NAME/SKILL.md regular file (max 256 KiB, no symlinks).');
  process.exit(1);
}

const validator = fileURLToPath(new URL('../../../skills/skill-manager/scripts/validate-skill.mjs', import.meta.url));
const result = spawnSync(process.execPath, [validator, dir], {
  encoding: 'utf8', timeout: 10_000, maxBuffer: 4096, stdio: ['ignore', 'pipe', 'pipe'],
});
if (result.error || ![0, 1].includes(result.status) || !result.stdout) {
  console.error('Skill validator could not finish within the local output and time limits.');
  process.exit(1);
}
console.log(result.stdout.trim());
process.exitCode = result.status;
