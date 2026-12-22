import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import register, { __resetDaemonForTest } from '../../extensions/superbash/index.ts';
import { validateToolArguments } from '@earendil-works/pi-ai';

test('job action schema accepts supported actions and rejects unknown ones', () => {
  let tool;
  register({ registerTool(value) { tool = value; }, on() {} });
  const validate = args => validateToolArguments(tool, { name: 'superbash', arguments: args });
  for (const action of ['run', 'status', 'cancel'])
    assert.equal(validate({ command: 'job', action }).action, action);
  assert.throws(() => validate({ command: 'job', action: 'restart' }));
  assert.throws(() => validate({ command: '' }));
});

function harness() {
  const handlers = new Map();
  let tool;
  register({ registerTool(value) { tool = value; }, on(name, fn) { handlers.set(name, fn); } });
  const ctx = { cwd: process.cwd() };
  return {
    run: (params, signal, overrides = {}) => tool.execute('test', params, signal, undefined, { ...ctx, ...overrides }),
    shutdown() { handlers.get('session_shutdown')?.(); },
    close() { handlers.get('session_shutdown')?.(); __resetDaemonForTest(); },
  };
}

test('background jobs can be checked without replaying the command', async () => {
  const h = harness();
  try {
    const first = await h.run({ command: 'sleep 0.15; printf background-ok', waitMs: 0 });
    const id = /Job ([a-f0-9-]+): running/.exec(first.content[0].text)?.[1];
    assert.ok(id);
    const foreground = await h.run({ command: 'printf foreground-ok' });
    assert.match(foreground.content[0].text, /foreground-ok/);
    const result = await h.run({ command: id, action: 'status', waitMs: 5000 });
    assert.match(result.content[0].text, /finished\nbackground-ok/);
    await assert.rejects(h.run({ command: 'unknown', action: 'status' }), /unknown job ID/);
    await assert.rejects(h.run({ command: 'true', waitMs: -1 }), /waitMs/);
  } finally { h.close(); }
});

test('invalid short status handle gives exact active IDs without guessing or cancelling', async () => {
  const h = harness();
  try {
    const first = await h.run({ command: 'sleep 2; printf recovered', waitMs: 0 });
    const id = /Job ([a-f0-9-]+): running/.exec(first.content[0].text)?.[1];
    assert.ok(id);
    await assert.rejects(h.run({ command: '3a', action: 'status' }), error => {
      assert.match(error.message, /unknown job ID in this session/);
      assert.match(error.message, /full job ID/);
      assert.ok(error.message.includes(id));
      return true;
    });
    await assert.rejects(h.run({ command: id.slice(0, 2), action: 'cancel' }), /full job ID/);
    const result = await h.run({ command: id, action: 'status', waitMs: 5000 });
    assert.match(result.content[0].text, /finished\nrecovered/);
    await assert.rejects(h.run({ command: '3a', action: 'status' }), error => {
      assert.ok(!error.message.includes(id));
      return true;
    });
  } finally { h.close(); }
});

test('a command completed during the initial wait returns the compact result', async () => {
  const h = harness();
  try {
    const result = await h.run({ command: 'printf compact-ok', waitMs: 5000 });
    assert.match(result.content[0].text, /compact-ok/);
    assert.doesNotMatch(result.content[0].text, /Job [a-f0-9-]+:/);
  } finally { h.close(); }
});

test('foreground calls do not queue behind a long-running foreground call', async () => {
  const h = harness();
  try {
    const slow = h.run({ command: 'sleep 0.8; printf slow' });
    const fast = await h.run({ command: 'printf fast' });
    assert.match(fast.content[0].text, /fast/);
    const marker = await Promise.race([
      slow.then(() => 'slow'),
      new Promise(resolve => setTimeout(() => resolve('pending'), 150)),
    ]);
    assert.equal(marker, 'pending');
    await slow;
  } finally { h.close(); }
});

test('session shutdown cancels all active foreground calls', async () => {
  const h = harness();
  try {
    const calls = [h.run({ command: 'sleep 10' }), h.run({ command: 'sleep 10' })];
    const settled = Promise.all(calls.map(call => assert.rejects(call, /Command aborted/)));
    await new Promise(resolve => setTimeout(resolve, 100));
    h.shutdown();
    await settled;
  } finally { h.close(); }
});

test('sequential background-enabled calls reuse their native worker', async () => {
  const h = harness();
  try {
    const first = await h.run({ command: 'printf "%s" "$PPID"', waitMs: 5000 });
    const second = await h.run({ command: 'printf "%s" "$PPID"', waitMs: 5000 });
    assert.match(first.content[0].text, /^\d+$/);
    assert.equal(second.content[0].text, first.content[0].text);
    const env = await h.run({ command: 'printf "x%s" "$PI_PROVIDER"', waitMs: 5000 });
    assert.equal(env.content[0].text, 'x');
    const withProvider = await h.run({ command: 'printf "%s" "$PI_PROVIDER"', waitMs: 5000 }, undefined,
      { model: { provider: 'fixture-provider', id: 'fixture-model' } });
    assert.equal(withProvider.content[0].text, 'fixture-provider');
    const cleared = await h.run({ command: 'printf "x%s" "$PI_PROVIDER"', waitMs: 5000 });
    assert.equal(cleared.content[0].text, 'x');
  } finally { h.close(); }
});

test('concurrent background jobs use distinct workers and remain independently pollable', async () => {
  const h = harness();
  try {
    const starts = await Promise.all([1, 2].map(() => h.run({
      command: 'sleep 0.15; printf "%s" "$PPID"', waitMs: 0,
    })));
    const ids = starts.map(r => /Job ([a-f0-9-]+): running/.exec(r.content[0].text)?.[1]);
    assert.ok(ids.every(Boolean));
    const results = await Promise.all(ids.map(command => h.run({ command, action: 'status', waitMs: 5000 })));
    const pids = results.map(r => /finished\n(\d+)/.exec(r.content[0].text)?.[1]);
    assert.ok(pids.every(Boolean));
    assert.notEqual(pids[0], pids[1]);
  } finally { h.close(); }
});

test('cancellation stops a background process and shutdown accepts no old handles', async () => {
  const h = harness();
  try {
    const first = await h.run({ command: 'sleep 20', waitMs: 0 });
    const id = /Job ([a-f0-9-]+): running/.exec(first.content[0].text)?.[1];
    assert.ok(id);
    const result = await h.run({ command: id, action: 'cancel', waitMs: 5000 });
    assert.match(result.content[0].text, /cancelled/);
    h.close();
    await assert.rejects(h.run({ command: id, action: 'status' }), /unknown job ID/);
  } finally { h.close(); }
});

test('status exposes bounded progress while a job is running', async () => {
  const h = harness();
  try {
    const first = await h.run({ command: 'sleep 0.15; printf progress-ready; sleep 3', waitMs: 0 });
    const id = /Job ([a-f0-9-]+): running/.exec(first.content[0].text)?.[1];
    assert.ok(id);
    let status;
    for (let i = 0; i < 60; i++) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      status = await h.run({ command: id, action: 'status' });
      if (status.content[0].text.includes('progress-ready')) break;
    }
    assert.match(status.content[0].text, /running[\s\S]*progress-ready/);
    const unchanged = await h.run({ command: id, action: 'status' });
    assert.match(unchanged.content[0].text, /running/);
    assert.doesNotMatch(unchanged.content[0].text, /progress-ready/);
    assert.match(unchanged.content[0].text, /No new output; if waiting, use status with waitMs=10000-30000/);
    await h.run({ command: id, action: 'cancel', waitMs: 5000 });
  } finally { h.close(); }
});

test('background timeout is terminal and cannot be restarted by status', async () => {
  const h = harness();
  try {
    const first = await h.run({ command: 'sleep 10', timeout: 0.1, waitMs: 0 });
    const id = /Job ([a-f0-9-]+): running/.exec(first.content[0].text)?.[1];
    assert.ok(id);
    const result = await h.run({ command: id, action: 'status', waitMs: 5000 });
    assert.match(result.content[0].text, /failed[\s\S]*timed out/i);
    assert.equal(result.isError, true);
    const again = await h.run({ command: id, action: 'status' });
    assert.deepEqual(again, result);
  } finally { h.close(); }
});

test('background nonzero exits retain the error and report failed status', async () => {
  const h = harness();
  try {
    const first = await h.run({ command: 'sleep 0.1; printf failure; exit 3', waitMs: 0 });
    const id = /Job ([a-f0-9-]+): running/.exec(first.content[0].text)?.[1];
    assert.ok(id);
    const result = await h.run({ command: id, action: 'status', waitMs: 5000 });
    assert.match(result.content[0].text, /failed[\s\S]*Command exited with code 3/);
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.exit_code, 3);
  } finally { h.close(); }
});

test('search glob errors include a targeted recovery hint', async () => {
  const h = harness();
  try {
    const result = await h.run({ command: "rg needle 'missing-superbash-glob-*'" });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Use rg -g 'pattern'/);
    assert.equal(result.structuredContent.exit_code, 2);
  } finally { h.close(); }
});

test('BSD cat -A failure suggests the supported equivalent', { skip: process.platform !== 'darwin' }, async () => {
  const h = harness();
  try {
    const result = await h.run({ command: '/bin/cat -A /dev/null' });
    assert.equal(result.structuredContent.exit_code, 1);
    assert.match(result.content[0].text, /Use cat -vet/);
  } finally { h.close(); }
});

test('missing python suggests python3 without retrying the command', async () => {
  const h = harness();
  try {
    const result = await h.run({ command: 'PATH=/nonexistent python' });
    assert.equal(result.structuredContent.exit_code, 127);
    assert.match(result.content[0].text, /Use python3 if available/);
    assert.match(result.content[0].text, /Check prior effects before retrying/);
  } finally { h.close(); }
});

test('a masked Python traceback is visible without changing the exit status', async () => {
  const h = harness();
  try {
    const result = await h.run({ command: `python3 -c 'raise ValueError("fixture")'; printf done` });
    assert.equal(result.structuredContent.exit_code, 0);
    assert.match(result.content[0].text, /Python traceback seen despite exit 0/);
    assert.notEqual(result.isError, true);
  } finally { h.close(); }
});

test('background job handles belong to the extension instance that issued them', async () => {
  const owner = harness();
  const other = harness();
  try {
    const first = await owner.run({ command: 'sleep 0.15; printf owner-ok', waitMs: 0 });
    const id = /Job ([a-f0-9-]+): running/.exec(first.content[0].text)?.[1];
    assert.ok(id);
    await assert.rejects(other.run({ command: id, action: 'status' }), /unknown job ID/);
    await assert.rejects(other.run({ command: id, action: 'cancel' }), /unknown job ID/);
    other.close();
    const result = await owner.run({ command: id, action: 'status', waitMs: 5000 });
    assert.match(result.content[0].text, /finished\nowner-ok/);
  } finally { other.close(); owner.close(); }
});

test('aborting the initial wait cancels the dispatched job', async () => {
  const h = harness();
  const controller = new AbortController();
  try {
    const pending = h.run({ command: 'sleep 10', waitMs: 5000 }, controller.signal);
    setTimeout(() => controller.abort(), 50);
    await assert.rejects(pending, /Command aborted/);
  } finally { h.close(); }
});

test('transport corruption stops the reported child without replaying the command', { skip: process.platform === 'win32' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'superbash-transport-'));
  const daemon = join(dir, 'daemon'), pidFile = join(dir, 'pid'), marker = join(dir, 'marker');
  const previous = process.env.SUPERBASH_BIN;
  const h = harness();
  writeFileSync(daemon, `#!${process.execPath}\n` + `
const { spawn } = require('node:child_process');
const fs = require('node:fs');
process.stdin.once('data', line => {
  const id = JSON.parse(line).id;
  const child = spawn(process.execPath, ['-e', ${JSON.stringify(`setTimeout(() => require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran'), 500)`)}], { detached: true, stdio: 'ignore' });
  fs.writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
  process.stdout.write(JSON.stringify({ id, partial: true, started: true, pid: child.pid }) + '\\n');
  setTimeout(() => process.stdout.write('invalid\\n'), 50);
});
`, { mode: 0o700 });
  process.env.SUPERBASH_BIN = daemon;
  try {
    await assert.rejects(h.run({ command: 'ignored' }), /outcome unknown/);
    await new Promise(resolve => setTimeout(resolve, 650));
    assert.equal(existsSync(marker), false);
  } finally {
    h.close();
    if (previous === undefined) delete process.env.SUPERBASH_BIN; else process.env.SUPERBASH_BIN = previous;
    if (existsSync(pidFile)) {
      try { process.kill(-Number(readFileSync(pidFile, 'utf8')), 'SIGKILL'); } catch {}
    }
    for (const file of [marker, pidFile, daemon]) if (existsSync(file)) unlinkSync(file);
    rmdirSync(dir);
  }
});
