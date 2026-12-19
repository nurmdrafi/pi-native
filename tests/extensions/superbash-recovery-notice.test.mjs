import assert from 'node:assert/strict';
import { readFileSync, unlinkSync } from 'node:fs';
import test from 'node:test';
import register, { addRecoveryNotice, __resetDaemonForTest } from '../../extensions/superbash/index.ts';

const marker = '[... omitted 100 chars / 2 lines ...]';
const text = `head\n\n${marker}\n\ntail\n[Full output: /tmp/example.log]`;
const notice = '[Omitted 2 lines. See log.]';

test('error-priority previews retain diagnostics between compact omission notices', () => {
  const marker = '\n[... omitted 100 chars / 2 lines ...]\n';
  const preview = 'start' + marker + 'error[E0308]' + marker + 'end';
  assert.equal(addRecoveryNotice(preview, 'error-priority', '/tmp/log'),
    'start\n' + notice + '\nerror[E0308]\n' + notice + '\nend');
  assert.equal(addRecoveryNotice(preview, 'error-priority', undefined), preview);
});

test('marks omitted head-tail output only when the full output is saved', () => {
  const result = addRecoveryNotice(text, 'head-tail', '/tmp/example.log');
  assert.equal(result, text.replace(marker, notice));
  for (const [input, strategy, path] of [
    [text, 'head-tail', undefined], [text, 'none', '/tmp/example.log'],
    ['complete output', 'head-tail', '/tmp/example.log'],
    [text.replace('100 chars / 2 lines', '100 chars'), 'head-tail', '/tmp/example.log'],
  ]) assert.equal(addRecoveryNotice(input, strategy, path), input);
});

test('does not exceed the byte or line budget, including an exit status', () => {
  const suffix = `\n\n${marker}\n\ntail`;
  const nearLimit = `${'x'.repeat(2048 - Buffer.byteLength(suffix.replace(marker, notice)))}${suffix}`;
  const withNotice = addRecoveryNotice(nearLimit, 'head-tail', '/tmp/example.log');
  assert.match(withNotice, /Omitted \d+ lines\. See log/);
  assert.equal(Buffer.byteLength(withNotice), 2048);
  const nearCap = 'x' + nearLimit;
  assert.equal(addRecoveryNotice(nearCap, 'head-tail', '/tmp/example.log'), nearCap);
  const lines = `${'line\n'.repeat(37)}\n${marker}\n\ntail`;
  assert.equal(addRecoveryNotice(lines, 'head-tail', '/tmp/example.log'), lines);
  const exact = nearLimit;
  assert.notEqual(addRecoveryNotice(exact, 'head-tail', '/tmp/example.log'), exact);
  assert.equal(addRecoveryNotice(exact, 'head-tail', '/tmp/example.log', 'Command exited with code 1'), exact);
});

test('a real clipped command keeps the saved output and adds the notice', async () => {
  let tool;
  register({ registerTool(value) { tool = value; }, on() {} });
  try {
    const ctx = { cwd: process.cwd(), sessionManager: { getSessionId: () => 'recovery-notice-test', getSessionFile: () => undefined } };
    const result = await tool.execute('recovery-notice-test', { command: 'seq 1 5000' }, undefined, undefined, ctx);
  assert.match(result.content[0].text, /Omitted \d+ lines\. See log/);
    assert.match(result.content[0].text, /\[Full output: .+\]/);
    assert.ok(result.details.fullOutputPath);
    assert.ok(Buffer.byteLength(result.content[0].text) <= 2048);
    assert.ok(result.content[0].text.split('\n').length <= 40);
  } finally { __resetDaemonForTest(); }
});

test('repeated progress uses a compact model-facing preview with exact recovery', async () => {
  let tool;
  let path;
  register({ registerTool(value) { tool = value; }, on() {} });
  try {
    const result = await tool.execute('repeated-progress', {
      command: 'i=0; while [ $i -lt 300 ]; do printf "progress ready\\n"; i=$((i+1)); done',
    }, undefined, undefined, { cwd: process.cwd() });
    path = result.details.fullOutputPath;
    assert.ok(path);
    assert.equal(readFileSync(path, 'utf8'), 'progress ready\n'.repeat(300));
    assert.equal(result.structuredContent.output, 'progress ready\n'.repeat(300));
    assert.match(result.content[0].text, /Omitted 299 lines\. See log/);
    assert.ok(Buffer.byteLength(result.content[0].text) < 200);
  } finally {
    if (path) unlinkSync(path);
    __resetDaemonForTest();
  }
});
