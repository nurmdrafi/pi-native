import assert from 'node:assert/strict';
import test from 'node:test';
import { maskedNodeTestReceipt } from '../../extensions/superbash/test-receipt.ts';
import register, { __resetDaemonForTest } from '../../extensions/superbash/index.ts';

test('only flags explicit Node failures masked by a successful shell exit', () => {
  const spec = '✖ failing tests:\nℹ tests 3\nℹ fail 1\n';
  const tap = 'not ok 1 - case\n# fail 1\n';
  assert.match(maskedNodeTestReceipt(spec, 0), /despite shell exit 0/);
  assert.match(maskedNodeTestReceipt(tap, 0), /rerun/);
  for (const text of ['ℹ fail 0\n', '# fail 0\n', 'not ok 1 - example', 'a test failed'])
    assert.equal(maskedNodeTestReceipt(text, 0), undefined);
  assert.equal(maskedNodeTestReceipt(spec, 1), undefined);
});

test('the shell result retains Node diagnostics and the actual exit code', async () => {
  let tool;
  register({ registerTool(value) { tool = value; }, on() {} });
  try {
    const command = `env -u NODE_TEST_CONTEXT node --test-reporter=tap --input-type=module -e 'import test from "node:test"; test("fixture failure", () => { throw Error("fixture diagnostic"); });'; printf done`;
    const result = await tool.execute('fixture', { command }, undefined, undefined, { cwd: process.cwd() });
    assert.equal(result.structuredContent.exit_code, 0);
    assert.match(result.content[0].text, /fixture diagnostic/);
    assert.match(result.content[0].text, /Node tests reported failures despite shell exit 0/);
  } finally { __resetDaemonForTest(); }
});
