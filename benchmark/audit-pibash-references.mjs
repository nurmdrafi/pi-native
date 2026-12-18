// Inventory source and documentation references without printing file contents.
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split('\0');
let matched = 0, lines = 0;
for (const path of files) {
  if (!path || !/\.(md|ts|mjs|js|json|rs|py|sh|toml)$/.test(path) ||
      /(^|\/)(\.env[^/]*|auth\.json|\.aws|\.codex|\.agents|node_modules|target)(\/|$)/i.test(path)) continue;
  try {
    if (!lstatSync(path).isFile()) continue;
    const hits = readFileSync(path, 'utf8').split('\n').flatMap((line, i) => /pibash/i.test(line) ? [i + 1] : []);
    if (!hits.length) continue;
    matched++;
    lines += hits.length;
    console.log(JSON.stringify({ path, lines: hits }));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
console.error(JSON.stringify({ files: matched, lines }));
