import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkStagedWhitespace } from './staged-whitespace.mjs';

const options = { timeout: 8000, maxBuffer: 256 * 1024, encoding: 'utf8' };
const whitespace = checkStagedWhitespace();
const validator = fileURLToPath(new URL('./staged-portable.mjs', import.meta.url));
const portable = spawnSync(process.execPath, [validator], { ...options, timeout: 10000 });
function summarize(label, result) {
  if (result.status === 0 && !result.error) return 'PASS ' + label;
  if (result.error || result.signal || result.status === null) return 'INCOMPLETE ' + label;
  const detail = (result.stderr || result.stdout || '').trim().slice(0, 1500);
  return 'FAIL ' + label + (detail ? '\n' + detail : '');
}
const result = whitespace.message + '\n' + summarize('staged portability', portable);
if (whitespace.code !== 0 || portable.status !== 0 || portable.error) {
  console.error(result);
  process.exitCode = 1;
} else {
  console.log(result);
}
