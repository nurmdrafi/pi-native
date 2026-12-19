import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import register, { __resetDaemonForTest } from '../../extensions/superbash/index.ts';

test('a pending Node test remains observable and can finish without waiting out the poll', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'superbash-pending-test-'));
  const fixture = join(dir, 'pending.mjs'), ready = join(dir, 'ready'), release = join(dir, 'release');
  const quote = s => "'" + s.replaceAll("'", "'\\''") + "'";
  let tool, shutdown;
  register({ registerTool(value) { tool = value; }, on(name, fn) { if (name === 'session_shutdown') shutdown = fn; } });
  const run = params => tool.execute('pending-test', params, undefined, undefined, { cwd: dir });
  try {
    writeFileSync(fixture, `
import test from 'node:test';
import { existsSync, writeFileSync } from 'node:fs';
test('controlled pending test', async () => {
  writeFileSync(process.env.READY_FILE, 'ready');
  console.error('pending diagnostic');
  await new Promise(resolve => {
    const timer = setInterval(() => {
      if (existsSync(process.env.RELEASE_FILE)) { clearInterval(timer); resolve(); }
    }, 20);
  });
});
`);
    const command = `env -u NODE_TEST_CONTEXT READY_FILE=${quote(ready)} RELEASE_FILE=${quote(release)} ${quote(process.execPath)} --test ${quote(fixture)}`;
    const started = await run({ command, waitMs: 0 });
    const id = /Job ([a-f0-9-]+): running/.exec(started.content[0].text)?.[1];
    assert.ok(id);
    for (let i = 0; i < 250 && !existsSync(ready); i++) await delay(20);
    assert.ok(existsSync(ready), 'fixture reached its pending state');
    const pending = await run({ command: id, action: 'status' });
    assert.match(pending.content[0].text, /running/);
    const poll = run({ command: id, action: 'status', waitMs: 30000 });
    writeFileSync(release, 'continue');
    const result = await poll;
    assert.match(result.content[0].text, /finished/);
    assert.match(result.content[0].text, /pending diagnostic/);
    assert.equal(result.structuredContent.exit_code, 0);
  } finally {
    shutdown?.();
    __resetDaemonForTest();
    for (const path of [fixture, ready, release]) if (existsSync(path)) unlinkSync(path);
    rmdirSync(dir);
  }
});
