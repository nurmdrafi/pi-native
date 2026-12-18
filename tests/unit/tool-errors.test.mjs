import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { registerToolErrors } from '../../extensions/tool-errors/index.ts';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'pi-tool-errors-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cache = join(root, '.cache');
  const dir = join(cache, 'errors');
  const handlers = new Map();
  registerToolErrors({ on(name, fn) { assert.ok(!handlers.has(name)); handlers.set(name, fn); } }, dir);
  return {
    root, cache, dir, file: join(dir, 'tool.ndjson'), provider: join(dir, 'provider.ndjson'),
    run(toolName, text, isError = true, fields = {}) {
      return handlers.get('tool_execution_end')({ toolName, isError, result: { content: [{ type: 'text', text }] }, ...fields });
    },
    message(role, stopReason) {
      return handlers.get('message_end')({ message: {
        role, stopReason, errorMessage: 'PRIVATE_ERROR', content: [{ type: 'text', text: 'PRIVATE_PROMPT' }],
      } });
    },
  };
}

function records(file) {
  return readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
}

test('logs finalized failures from native, unexecuted, and nested tools, without sensitive data', (t) => {
  const f = fixture(t);
  const privateText = 'PRIVATE_TEST_PAYLOAD';
  f.run('piread', privateText, false);
  assert.equal(existsSync(f.file), false);
  assert.equal(f.run('superbash', `${privateText}\nCommand exited with code 17`), undefined);
  f.run('piedit', `Permission Gate (Fixture): ${privateText}`);
  f.run('custom-remote', privateText, true, { parentToolCallId: 'nested/id', args: { token: privateText } });
  const body = readFileSync(f.file, 'utf8');
  assert.doesNotMatch(body, /PRIVATE_TEST_PAYLOAD|nested\/id/);
  const entries = body.trim().split('\n').map(JSON.parse);
  assert.deepEqual(entries.map(({ ts, ...rest }) => { assert.ok(Number.isFinite(Date.parse(ts))); return rest; }), [
    { tool: 'superbash', kind: 'command_exit', exitCode: 17 },
    { tool: 'piedit', kind: 'gate_rejection' },
    { tool: 'custom-remote', kind: 'other' },
  ]);
  assert.equal(statSync(f.file).mode & 0o777, 0o600);
  assert.equal(statSync(f.dir).mode & 0o777, 0o700);
  assert.equal(existsSync(f.provider), false);
});

test('distinguishes browser readiness and approval from tool failures without logging Chrome details', (t) => {
  const f = fixture(t);
  f.run('browser', 'not-armed: Chrome remote debugging is not enabled. PRIVATE_CASE_TEXT');
  f.run('browser', 'chrome-profile-access-denied: PRIVATE_CASE_TEXT');
  f.run('browser', 'allow-pending: PRIVATE_CASE_TEXT');
  f.run('browser', 'Browser access was declined or requires interactive approval.');
  f.run('browser', 'mcp-server-exited: PRIVATE_CASE_TEXT');
  f.run('browser', 'timeout: PRIVATE_CASE_TEXT');
  f.run('browser', 'Command exited with code 9');
  assert.deepEqual(records(f.file).map(({ ts, ...record }) => record), [
    { tool: 'browser', kind: 'browser_not_armed' },
    { tool: 'browser', kind: 'browser_profile_access_denied' },
    { tool: 'browser', kind: 'browser_approval_pending' },
    { tool: 'browser', kind: 'gate_rejection' },
    { tool: 'browser', kind: 'browser_bridge_unavailable' },
    { tool: 'browser', kind: 'timeout' },
    { tool: 'browser', kind: 'other' },
  ]);
  assert.doesNotMatch(readFileSync(f.file, 'utf8'), /PRIVATE_CASE_TEXT/);
});

test('prefers shell exit metadata and only accepts legacy status at the end', (t) => {
  const f = fixture(t);
  f.run('superbash', 'Command exited with code 9\nmore output', true, {
    result: {
      content: [{ type: 'text', text: 'Command exited with code 9\nmore output' }],
      structuredContent: { exit_code: 17, output: 'PRIVATE_CASE_TEXT' },
    },
  });
  f.run('superbash', 'Command exited with code 9\nmore output');
  f.run('superbash', 'line one\nCommand exited with code 9');
  f.run('superbash', 'partial output\n\nCommand timed out after 2 seconds');
  f.run('superbash', 'partial output\n\nCommand aborted');
  f.run('superbash', 'Permission Gate: PRIVATE_CASE_TEXT\nCommand exited with code 9');
  assert.deepEqual(records(f.file).map(({ ts, ...record }) => record), [
    { tool: 'superbash', kind: 'command_exit', exitCode: 17 },
    { tool: 'superbash', kind: 'other' },
    { tool: 'superbash', kind: 'command_exit', exitCode: 9 },
    { tool: 'superbash', kind: 'timeout' },
    { tool: 'superbash', kind: 'aborted' },
    { tool: 'superbash', kind: 'gate_rejection' },
  ]);
  assert.doesNotMatch(readFileSync(f.file, 'utf8'), /PRIVATE_CASE_TEXT/);
});

test('appends beyond the former rotation limit without changing legacy ledgers', (t) => {
  const f = fixture(t);
  const legacy = join(f.cache, 'tool-errors');
  mkdirSync(legacy, { recursive: true });
  for (const name of ['events.ndjson', 'events.previous.ndjson']) writeFileSync(join(legacy, name), `legacy:${name}`);
  mkdirSync(f.dir, { mode: 0o700 });
  const seed = JSON.stringify({ ts: '2026-01-01T00:00:00.000Z', tool: 'seed', kind: 'other' }) + '\n';
  const count = Math.floor(1024 * 1024 / seed.length);
  writeFileSync(f.file, seed.repeat(count), { mode: 0o600 });
  for (const tool of ['first', 'second', 'third']) f.run(tool, 'ENOENT: private path');
  assert.ok(statSync(f.file).size > 1024 * 1024);
  const entries = records(f.file);
  assert.equal(entries.length, count + 3);
  assert.ok(entries.slice(0, count).every((entry) => entry.tool === 'seed'));
  assert.deepEqual(entries.slice(count).map(({ tool }) => tool), ['first', 'second', 'third']);
  assert.deepEqual(readdirSync(f.dir), ['tool.ndjson']);
  for (const name of ['events.ndjson', 'events.previous.ndjson']) assert.equal(readFileSync(join(legacy, name), 'utf8'), `legacy:${name}`);
});

test('records each failed assistant attempt without payloads or tool duplicates', (t) => {
  const f = fixture(t);
  f.message('toolResult', 'error');
  f.message('user', 'error');
  f.message('assistant', 'aborted');
  assert.equal(existsSync(f.dir), false);
  assert.equal(f.message('assistant', 'error'), undefined);
  f.message('assistant', 'error');
  f.message('assistant', 'stop');
  assert.equal(existsSync(f.file), false);
  assert.equal(statSync(f.provider).mode & 0o777, 0o600);
  assert.deepEqual(records(f.provider).map(({ ts, ...rest }) => {
    assert.ok(Number.isFinite(Date.parse(ts)));
    return rest;
  }), [{ kind: 'model_response_error' }, { kind: 'model_response_error' }]);
  assert.doesNotMatch(readFileSync(f.provider, 'utf8'), /PRIVATE_/);
});

test('a symlink at the log path is not followed and logging cannot change the result', (t) => {
  const f = fixture(t);
  const target = join(f.root, 'target');
  writeFileSync(target, 'untouched', { mode: 0o600 });
  mkdirSync(f.dir, { recursive: true, mode: 0o700 });
  symlinkSync(target, f.file);
  const warn = t.mock.method(process.stderr, 'write', () => true);
  assert.equal(f.run('plugin', 'error'), undefined);
  assert.equal(f.run('plugin', 'error'), undefined);
  warn.mock.restore();
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(readFileSync(target, 'utf8'), 'untouched');
});

test('rejects a symlinked ledger directory and warns once per affected scope', (t) => {
  const f = fixture(t);
  const target = join(f.root, 'target');
  mkdirSync(target, { mode: 0o700 });
  mkdirSync(f.cache);
  symlinkSync(target, f.dir);
  const warn = t.mock.method(process.stderr, 'write', () => true);
  for (let i = 0; i < 2; i++) {
    assert.equal(f.run('plugin', 'PRIVATE_ERROR'), undefined);
    assert.equal(f.message('assistant', 'error'), undefined);
  }
  warn.mock.restore();
  assert.equal(warn.mock.callCount(), 2);
  for (const { arguments: args } of warn.mock.calls) assert.doesNotMatch(args[0], /PRIVATE_|target|pi-tool-errors-/);
  assert.deepEqual(readdirSync(target), []);
});

test('rejects a non-private ledger file', (t) => {
  const f = fixture(t);
  mkdirSync(f.dir, { recursive: true, mode: 0o700 });
  writeFileSync(f.file, 'untouched', { mode: 0o644 });
  const warn = t.mock.method(process.stderr, 'write', () => true);
  assert.equal(f.run('plugin', 'error'), undefined);
  warn.mock.restore();
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(readFileSync(f.file, 'utf8'), 'untouched');
});

test('distinguishes recurring edit and reader classes without emitting any request data', (t) => {
  const f = fixture(t);
  f.run('piedit', 'Could not find edits[3] in PRIVATE_PATH. No edits were applied; the file is unchanged. Start your reread at line 83 with limit 10.');
  f.run('piedit', 'Could not find the exact text in PRIVATE_PATH.');
  f.run('piedit', 'Could not find edits[1] in PRIVATE_PATH. Merge these edits into one edit.');
  f.run('piread', 'piread: hits cannot combine with offset/limit. PRIVATE_QUERY');
  f.run('piread', 'piread: hits must be a non-empty string');
  f.run('superbash', 'piread: hits cannot combine with offset/limit.');
  assert.deepEqual(records(f.file).map(({ ts, ...record }) => record), [
    { tool: 'piedit', kind: 'edit_anchor_missing', reason: 'batch_anchor_missing' },
    { tool: 'piedit', kind: 'edit_anchor_missing', reason: 'single_anchor_missing' },
    { tool: 'piedit', kind: 'edit_anchor_missing', reason: 'dependent_batch' },
    { tool: 'piread', kind: 'invalid_arguments', reason: 'mixed_read_modes' },
    { tool: 'piread', kind: 'invalid_arguments' },
    { tool: 'superbash', kind: 'invalid_arguments' },
  ]);
  assert.doesNotMatch(readFileSync(f.file, 'utf8'), /PRIVATE_|edits\[|line 83/);
});
