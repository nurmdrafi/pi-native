import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function checkStagedWhitespace(cwd = process.cwd()) {
  const result = spawnSync('git', ['--no-pager', '--no-optional-locks', '-c', 'core.fsmonitor=false',
    'diff', '--cached', '--no-ext-diff', '--no-textconv', '--check', '--'], {
    cwd, timeout: 8000, stdio: 'ignore', env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
  });
  if (result.status === 0 && !result.error) {
    return { code: 0, message: 'PASS staged whitespace: no whitespace errors in the staged diff.' };
  }
  if (result.status === 2 && !result.error && !result.signal) {
    return { code: 1, message: 'FAIL staged whitespace: Git found whitespace errors in the staged diff.' };
  }
  return { code: 1, message: 'INCOMPLETE staged whitespace: Git could not check the staged diff.' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = checkStagedWhitespace();
  (result.code ? console.error : console.log)(result.message);
  process.exitCode = result.code;
}
