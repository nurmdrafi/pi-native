import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = mkdtempSync(join(tmpdir(), 'pi-workflow-patch-replay-'));
const cli = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const file = 'fixture.js';
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' };
const exec = (command, args) => execFileSync(command, args, { cwd, env, encoding: 'utf8' });
const git = (...args) => exec('git', args);
const count = (out) => Buffer.byteLength(out);
const grade = (out, required) => required.every((line) => out.split('\n').includes(line));
const prefix = 'requiredStart';
const suffix = 'requiredEnd';
const unchanged = 'export const invariant = true;\n'.repeat(16);
const generated = (value) => Array.from({ length: 1200 }, (_, i) =>
  'export const option' + i + ' = "' + value + '";\n').join('');
const source = (start, middle, end) =>
  'export const first = "' + start + '";\n' + unchanged + middle + unchanged + 'export const last = "' + end + '";\n';
const plus = (label, value) => '+export const ' + label + ' = "' + value + '";';
const write = (value) => writeFileSync(join(cwd, file), value);
const commit = () => {
  git('add', '--', file);
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
};
try {
  git('init', '-q');
  write(source('old', '', 'old'));
  commit();
  write(source(prefix, '', suffix));
  const full = () => git('--literal-pathspecs', 'diff', '--no-ext-diff', '--no-textconv', '--no-color', '--', file);
  const preview = () => exec(process.execPath, [cli, 'review', 'patch', 'unstaged', file]);
  const run = (name, required, usePreview = true, expectedFollowUp = false) => {
    const before = git('status', '--porcelain');
    const fullOutput = full();
    const first = usePreview ? preview() : full();
    const followUp = !grade(first, required);
    assert.equal(followUp, expectedFollowUp, name);
    if (followUp) assert.match(first, /^Partial patch preview/);
    assert.ok(grade(fullOutput, required));
    assert.ok(grade(followUp ? fullOutput : first, required));
    assert.equal(git('status', '--porcelain'), before);
    console.log(JSON.stringify({ task: name, baselineReads: 1, baselineBytes: count(fullOutput),
      selectedReads: followUp ? 2 : 1, selectedBytes: count(first) + (followUp ? count(fullOutput) : 0),
      selected: usePreview ? 'preview' : 'full' }));
  };
  run('small tracked change', [plus('first', prefix), plus('last', suffix)]);
  write(source('old', generated('old'), 'old'));
  commit();
  write(source(prefix, generated('new'), suffix));
  run('large change: verify an early line only', [plus('first', prefix)]);
  run('large change: late evidence, preview first', [plus('last', suffix)], true, true);
  run('large change: full review scope known upfront', [plus('first', prefix), plus('last', suffix)], false);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
