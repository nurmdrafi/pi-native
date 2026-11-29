const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

const script = join(__dirname, '../../skills/brainstorming/scripts/stop-server.sh');

test('stop refuses a state directory symlinked outside the session', () => {
  const root = mkdtempSync(join(tmpdir(), 'brainstorm-stop-test-'));
  const session = join(root, 'session');
  const outside = join(root, 'outside');
  mkdirSync(session);
  mkdirSync(outside);
  symlinkSync(outside, join(session, 'state'), 'dir');

  const result = spawnSync('bash', [script, session], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(JSON.parse(result.stdout).error, /state directory/);
});

test('stop clears stale connection information and records the reason', () => {
  const session = mkdtempSync(join(tmpdir(), 'brainstorm-stop-test-'));
  const state = join(session, 'state');
  mkdirSync(state);
  const info = join(state, 'server-info');
  writeFileSync(info, '{}');
  writeFileSync(join(state, 'server.pid'), 'not-a-pid');

  const result = spawnSync('bash', [script, session], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'stale_pid');
  assert.equal(existsSync(info), false);
  assert.equal(JSON.parse(readFileSync(join(state, 'server-stopped'), 'utf8')).reason, 'stale_pid');
});
