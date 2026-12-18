import assert from 'node:assert/strict';
import test from 'node:test';
import register, { addRecoveryNotice, __resetDaemonForTest } from '../../extensions/pibash/index.ts';

const marker = '[... omitted 100 chars / 2 lines ...]';
const text = `head\n\n${marker}\n\ntail\n[Full output: /tmp/example.log]`;
const notice = '[Omitted lines may matter; see saved output.]';

test('marks omitted head-tail output only when the full output is saved', () => {
  const result = addRecoveryNotice(text, 'head-tail', '/tmp/example.log');
  assert.equal(result, text.replace(marker, `${marker} ${notice}`));
  for (const [input, strategy, path] of [
    [text, 'head-tail', undefined], [text, 'none', '/tmp/example.log'],
    ['complete output', 'head-tail', '/tmp/example.log'],
    [text.replace('100 chars / 2 lines', '100 chars'), 'head-tail', '/tmp/example.log'],
  ]) assert.equal(addRecoveryNotice(input, strategy, path), input);
});

test('does not exceed the byte or line budget, including an exit status', () => {
  const suffix = `\n\n${marker}\n\ntail`;
  const nearLimit = `${'x'.repeat(2002 - Buffer.byteLength(suffix))}${suffix}`;
  const withNotice = addRecoveryNotice(nearLimit, 'head-tail', '/tmp/example.log');
  assert.match(withNotice, /Omitted lines may matter/);
  assert.equal(Buffer.byteLength(withNotice), 2048);
  const nearCap = `${'x'.repeat(1970)}\n\n${marker}\n\ntail`;
  assert.equal(addRecoveryNotice(nearCap, 'head-tail', '/tmp/example.log'), nearCap);
  const lines = `${'line\n'.repeat(37)}\n${marker}\n\ntail`;
  assert.equal(addRecoveryNotice(lines, 'head-tail', '/tmp/example.log'), lines);
  const exact = `${'x'.repeat(1930)}\n\n${marker}\n\ntail`;
  assert.notEqual(addRecoveryNotice(exact, 'head-tail', '/tmp/example.log'), exact);
  assert.equal(addRecoveryNotice(exact, 'head-tail', '/tmp/example.log', 'Command exited with code 1'), exact);
});

test('a real clipped command keeps the saved output and adds the notice', async () => {
  let tool;
  register({ registerTool(value) { tool = value; }, on() {} });
  try {
    const ctx = { cwd: process.cwd(), sessionManager: { getSessionId: () => 'recovery-notice-test', getSessionFile: () => undefined } };
    const result = await tool.execute('recovery-notice-test', { command: 'seq 1 5000' }, undefined, undefined, ctx);
    assert.match(result.content[0].text, /Omitted lines may matter; see saved output/);
    assert.match(result.content[0].text, /\[Full output: .+\]/);
    assert.ok(result.details.fullOutputPath);
    assert.ok(Buffer.byteLength(result.content[0].text) <= 2048);
    assert.ok(result.content[0].text.split('\n').length <= 40);
  } finally { __resetDaemonForTest(); }
});
