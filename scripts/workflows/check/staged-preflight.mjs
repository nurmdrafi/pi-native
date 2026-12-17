import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const options = { timeout: 8000, maxBuffer: 256 * 1024, encoding: 'utf8' };
const whitespace = spawnSync('git', ['--no-pager', '--no-optional-locks', '-c', 'core.fsmonitor=false',
  'diff', '--cached', '--no-ext-diff', '--no-textconv', '--check', '--'], options);
const validator = fileURLToPath(new URL('./staged-portable.mjs', import.meta.url));
const portable = spawnSync(process.execPath, [validator], { ...options, timeout: 10000 });
function summarize(label, result, includeDetail = true) {
  if (result.status === 0 && !result.error) return 'PASS ' + label;
  if (result.error || result.signal || result.status === null) return 'INCOMPLETE ' + label;
  const detail = includeDetail ? (result.stderr || result.stdout || '').trim().slice(0, 1500) : '';
  return 'FAIL ' + label + (detail ? '\n' + detail : '');
}
const result = summarize('staged whitespace', whitespace, false) + '\n' + summarize('staged portability', portable);
if (whitespace.status !== 0 || portable.status !== 0 || whitespace.error || portable.error) {
  console.error(result);
  process.exitCode = 1;
} else {
  console.log(result);
}
