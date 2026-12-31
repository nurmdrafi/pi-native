import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const audit = fileURLToPath(new URL('../../scripts/session-cost.mjs', import.meta.url));
const check = fileURLToPath(new URL('../../scripts/run-check.mjs', import.meta.url));
const { checkLabel } = await import('../../scripts/run-check.mjs');

async function session(t) {
  const dir = await mkdtemp(join(tmpdir(), 'pi session audit '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return async (day, id, cwd = dir) => {
    const path = join(dir, `2026-12-${day}T14-00-00-000Z_${id}.jsonl`);
    const message = (role, extras) => ({ type: 'message', message: { role, ...extras } });
    const entries = [
      { type: 'session', id, cwd, timestamp: `2026-12-${day}T14:00:00.000Z` },
      message('user', { content: 'private prompt' }),
      message('assistant', { usage: { input: 25, cacheRead: 70, cacheWrite: 5, output: 10, reasoning: 2, cost: { total: 0.01 } } }),
      message('toolResult', { toolName: 'piread', content: [{ type: 'text', text: 'private reply' }, { type: 'image', data: 'abc' }] }),
      message('assistant', { usage: { input: 10, cacheRead: 95, output: 5, cost: { total: 0.02 } } }),
    ];
    await writeFile(path, `${entries.map((entry) => JSON.stringify(entry)).join('\n')}\n`);
    return path;
  };
}

function run(script, args, env = process.env) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
  assert.ifError(result.error);
  return result;
}

test('current uses PI_SESSION_FILE even with newer logs; totals do not expose transcript text', async (t) => {
  const create = await session(t);
  const path = await create('02', 'current-id');
  await create('03', 'newer-id');
  const result = run(audit, ['current'], { ...process.env, PI_SESSION_FILE: path });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Session current-id/);
  assert.match(result.stdout, /2 model calls, 35 fresh, 165 cached read, 5 cache write, 15 output/);
  assert.match(result.stdout, /peak input context 105/);
  assert.match(result.stdout, /piread: 13 text bytes, 1 image/);
  assert.doesNotMatch(result.stdout, /private|newer-id/);
});

test('previous excludes the active session, newer logs, and other project headers', async (t) => {
  const create = await session(t);
  const current = await create('04', 'current-id');
  const previous = await create('02', 'previous-id');
  await create('03', 'other-project', tmpdir());
  await create('05', 'newer-id');
  const env = { ...process.env, PI_SESSION_FILE: current };
  assert.match(run(audit, ['previous'], env).stdout, /Session previous-id/);
  assert.match(run(audit, ['--file', previous], { ...env, PI_SESSION_FILE: '' }).stdout, /Session previous-id/);
  const missing = run(audit, ['previous'], { ...env, PI_SESSION_FILE: previous });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /No earlier session for this project/);
  assert.equal(missing.stdout, '');
});

test('missing active log is an error, not a guess', () => {
  const result = run(audit, ['current'], { ...process.env, PI_SESSION_FILE: '' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /PI_SESSION_FILE.*--file/);
});

test('goal continuations form separate cost groups without exposing their content', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'pi-goal-cost-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'session.jsonl');
  const message = (role, extra = {}) => ({ type: 'message', message: { role, ...extra } });
  const usage = { input: 1, output: 1, cost: { total: 0.01 } };
  const entries = [
    { type: 'session', id: 'goal-cost', cwd: dir },
    message('custom', { customType: 'freehand-goal-continuation', content: 'private goal' }),
    message('assistant', { usage }),
    message('custom', { customType: 'freehand-goal-continuation', content: 'private goal' }),
    message('assistant', { usage }),
  ];
  await writeFile(path, entries.map(entry => JSON.stringify(entry)).join('\n') + '\n');
  const result = run(audit, ['--file', path]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /line 2: 1 model calls/);
  assert.match(result.stdout, /line 4: 1 model calls/);
  assert.match(result.stdout, /2 model calls/);
  assert.doesNotMatch(result.stdout, /private goal/);
});

test('session speed reports deduplicated measured durations and tool batching, never raw content', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'pi-speed-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'session.jsonl');
  const m = (role, extra) => ({ type: 'message', message: { role, ...extra } });
  const tc = { type: 'toolCall', id: 'secret-call', name: 'superbash', arguments: { command: 'PRIVATE PAYLOAD' } };
  const usage = { input: 1, output: 1 };
  const first = m('assistant', { responseId: 'a', usage, durationMs: 6000, content: [tc] });
  const rows = [
    { type: 'session', id: 'speed', cwd: dir },
    first, first,
    m('toolResult', { toolCallId: 't', durationMs: 200, content: [{ type: 'text', text: 'PRIVATE RESULT' }] }),
    m('toolResult', { toolCallId: 't', durationMs: 200 }),
    m('assistant', { responseId: 'b', usage, durationMs: 4000, content: [tc, tc] }),
    m('assistant', { responseId: 'c', usage, durationMs: -1, content: [] }),
    m('toolResult', { toolCallId: 'u', durationMs: 800 }),
    m('toolResult', { toolCallId: 'v' }),
  ];
  await writeFile(path, rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  const result = run(audit, ['--file', path]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Total: 3 model calls/);
  assert.match(result.stdout, /Model duration: 10\.00s \(2\/3 timed\)/);
  assert.match(result.stdout, /Tool duration: 1\.00s \(2\/3 timed\)/);
  assert.match(result.stdout, /Single-call turns: 1\/2 \(50%\)/);
  assert.doesNotMatch(result.stdout, /PRIVATE PAYLOAD|PRIVATE RESULT|secret-call/);
  const totals = run(audit, ['current', '--totals'], { ...process.env, PI_SESSION_FILE: path });
  assert.equal(totals.status, 0, totals.stderr);
  assert.doesNotMatch(totals.stdout, /Model duration|Tool duration|Single-call turns/);
});

test('check runner hides success output and saves both failure streams', async (t) => {
  const pass = run(check, [process.execPath, '-e', "console.log('large success transcript')"]);
  assert.equal(pass.status, 0, pass.stderr);
  assert.match(pass.stdout, /^PASS /);
  assert.doesNotMatch(pass.stdout, /large success transcript/);
  const fail = run(check, [process.execPath, '-e', "console.log(10000 + 23); console.error(40000 + 56); process.exit(7)"]);
  assert.equal(fail.status, 7);
  assert.match(fail.stderr, /^FAIL /);
  assert.doesNotMatch(fail.stderr, /10023|40056/);
  const path = /Log: (.+)/.exec(fail.stderr)?.[1];
  assert.ok(path);
  t.after(async () => {
    await rm(path, { force: true });
    await rmdir(dirname(path));
  });
  const output = await readFile(path, 'utf8');
  assert.match(output, /10023/);
  assert.match(output, /40056/);
});

test('check runner can retain successful evidence without printing it', async (t) => {
  const result = run(check, ['--keep-log', '--', process.execPath, '-e', "console.log(123456789)"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^PASS /);
  assert.doesNotMatch(result.stdout, /123456789/);
  const path = /Log: (.+)/.exec(result.stdout)?.[1];
  assert.ok(path);
  t.after(async () => {
    await rm(path, { force: true });
    await rmdir(dirname(path));
  });
  assert.equal(await readFile(path, 'utf8'), '123456789\n');
});

test('check receipts distinguish test families without exposing arbitrary arguments', () => {
  assert.equal(checkLabel('npm', ['run', 'typecheck']), 'npm (typecheck)');
  assert.equal(checkLabel('pnpm', ['test', '--token', 'PRIVATE']), 'pnpm (test)');
  assert.equal(checkLabel('npm', ['run', 'test:private-setting']), 'npm (test)');
  assert.equal(checkLabel('git', ['diff', '--check', '--', 'PRIVATE']), 'git (diff check)');
  assert.equal(checkLabel('git', ['diff', '--', '--check']), 'git');
  assert.equal(checkLabel('npm', ['run', 'PRIVATE']), 'npm');
  assert.equal(checkLabel('node', ['--test']), 'node (test)');
  assert.equal(checkLabel('node', ['node_modules/typescript/bin/tsc', '--noEmit']), 'node (typecheck)');
});
