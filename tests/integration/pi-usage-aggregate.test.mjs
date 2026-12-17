import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const audit = fileURLToPath(new URL('../../scripts/pi-usage-audit/audit.py', import.meta.url));
const stamp = '2026-12-10T00:00:00+00:00';

test('aggregate usage is read-only, redacts identifiers, and matches the private counters', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pi-aggregate-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sessions = join(root, 'sessions');
  const proj = join(sessions, 'PRIVATE-project');
  mkdirSync(proj, { recursive: true });
  const call = (id, name) => ({ type: 'toolCall', id, name, arguments: { path: 'PRIVATE-argument' } });
  const result = (id, name, text) => ({ role: 'toolResult', toolCallId: id, toolName: name, content: [{ type: 'text', text }] });
  const messages = [
    { role: 'assistant', provider: 'PRIVATE-provider', model: 'PRIVATE-model',
      usage: { input: 17, output: 4, cacheRead: 100000, cacheWrite: 0, totalTokens: 100021, cost: { total: 0 } },
      content: [call('a', 'piread'), call('b', 'PRIVATE-custom-tool')] },
    result('a', 'piread', 'PRIVATE-output'.repeat(120)),
    result('b', 'PRIVATE-custom-tool', 'PRIVATE-value'),
  ];
  const rows = [
    { type: 'session', timestamp: stamp, cwd: 'PRIVATE-cwd', id: 'PRIVATE-session' },
    ...messages.map(message => ({ type: 'message', timestamp: stamp, message })),
  ];
  writeFileSync(join(proj, 'PRIVATE-session.jsonl'), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  const run = (...mode) => spawnSync('python3', [audit, '--sessions', sessions, '--end',
    '2026-12-16T00:00:00+00:00', '--fresh-only', ...mode], {
    cwd: root, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }, encoding: 'utf8',
  });
  const before = readdirSync(root);
  const resultJson = run('--summary-json');
  assert.equal(resultJson.status, 0, resultJson.stderr);
  assert.deepEqual(readdirSync(root), before);
  assert.doesNotMatch(resultJson.stdout + resultJson.stderr, /PRIVATE-|session\.jsonl/);
  const summary = JSON.parse(resultJson.stdout);
  assert.equal(summary.turnsAtOrAbove100kContext, 1);
  assert.equal(summary.tools.other.results, 1);
  assert.equal(summary.waste.large_unranged_read.count, 1);

  const privateOut = join(root, 'private');
  const detailed = run('--out', privateOut);
  assert.equal(detailed.status, 0, detailed.stderr);
  const weekly = JSON.parse(readFileSync(join(privateOut, 'weekly.jsonl'), 'utf8'));
  const tools = readFileSync(join(privateOut, 'tools.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(summary.turns, weekly.turns);
  assert.equal(summary.usage.cacheRead, weekly.cacheRead);
  assert.equal(summary.tools.piread.chars, tools.find(row => row.tool === 'piread').chars);
  assert.equal(run('--summary-json', '--out', join(root, 'conflict')).status, 2);
  assert.ok(!readdirSync(root).includes('conflict'));
});

test('explicit aggregate windows handle UTC offsets and retain only in-window retries', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pi-window-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const call = (id) => ({ type: 'toolCall', id, name: 'piread', arguments: { path: 'PRIVATE-retry-arg' } });
  const at = (minute, message) => ({ type: 'message', timestamp: `2026-12-15T18:${minute}:00Z`, message });
  const assistant = (id) => ({
    role: 'assistant', provider: 'fixture', model: 'fixture',
    usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { total: 0 } },
    content: [call(id)],
  });
  const failed = { role: 'toolResult', toolCallId: 'first', toolName: 'piread', isError: true,
    content: [{ type: 'text', text: 'PRIVATE-error-text' }] };
  const rows = [
    { type: 'session', timestamp: '2026-12-15T18:00:00Z', cwd: 'PRIVATE-cwd', id: 'PRIVATE-first' },
    at('00', assistant('first')), at('01', failed), at('02', assistant('retry')),
    at('03', assistant('excluded')),
  ];
  writeFileSync(join(root, 'fixture.jsonl'), rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
  writeFileSync(join(root, 'earlier.jsonl'), JSON.stringify({
    type: 'session', timestamp: '2026-12-15T17:59:59Z', cwd: 'PRIVATE-earlier', id: 'PRIVATE-earlier',
  }) + '\n' + JSON.stringify(at('01', assistant('earlier'))) + '\n');
  const run = (start, ...mode) => spawnSync('python3', [audit, '--sessions', root, '--end',
    '2026-12-16T00:03:00+06:00', '--start', start, '--fresh-only', ...mode],
    { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  const output = run('2026-12-15T18:00:00Z', '--summary-json');
  assert.equal(output.status, 0, output.stderr);
  const report = JSON.parse(output.stdout);
  assert.deepEqual(report.window, { start: '2026-12-16T00:00:00+06:00', end: '2026-12-16T00:03:00+06:00', freshOnly: true });
  assert.equal(report.sessions, 1);
  assert.equal(report.turns, 2);
  assert.equal(report.tools.piread.calls, 2);
  assert.equal(report.tools.piread.errors, 1);
  assert.equal(report.tools.piread.retriesAfterError, 1);
  assert.equal(report.waste.exact_retry_after_error.count, 1);
  assert.doesNotMatch(output.stdout, /PRIVATE-|fixture\.jsonl/);
  assert.equal(run('2026-12-16T00:03:00+06:00', '--summary-json').status, 2);
  assert.equal(run('2026-12-15T18:00:00', '--summary-json').status, 2);
  assert.equal(run('2026-12-15T18:00:00Z', '--out', join(root, 'not-created')).status, 2);
  assert.deepEqual(readdirSync(root).sort(), ['earlier.jsonl', 'fixture.jsonl']);
});

test('browser aggregate groups by known operation without exposing arbitrary operation or payload', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pi-browser-metrics-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const calls = ['__inspect__', 'take_screenshot', 'PRIVATE-custom-operation', 'take_snapshot', 'take_screenshot'];
  const footer = '[truncated to 40 lines / 2 KB; full output: /tmp/PRIVATE-browser.txt]';
  const outputs = [`quoted ${footer} inline`, 'inline fixture', 'PRIVATE-result',
    `snapshot\n\n${footer}\n\nimages written (view with read): /tmp/PRIVATE-artifact`,
    'images written (view with read): /tmp/PRIVATE-screenshot.png'];
  const asRecord = (message) => ({ type: 'message', timestamp: stamp, message });
  const rows = [
    { type: 'session', timestamp: stamp, cwd: 'PRIVATE-cwd', id: 'PRIVATE-browser' },
    asRecord({ role: 'assistant', provider: 'fixture', model: 'fixture',
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { total: 0 } },
      content: calls.map((tool, index) => ({ type: 'toolCall', id: String(index), name: 'browser',
        arguments: { tool, args: { url: 'PRIVATE-url' } } })) }),
    ...calls.map((_name, index) => asRecord({ role: 'toolResult', toolName: 'browser', toolCallId: String(index),
      isError: index === 2, content: [{ type: 'text', text: outputs[index] }, ...(index === 1 ? [{ type: 'image' }] : [])] })),
    asRecord({ role: 'toolResult', toolName: 'browser', toolCallId: 'unmatched', content: [] }),
  ];
  writeFileSync(join(root, 'safe.jsonl'), rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
  const p = spawnSync('python3', [audit, '--sessions', root, '--end', '2026-12-16T00:00:00Z',
    '--fresh-only', '--summary-json'], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.equal(p.status, 0, p.stderr);
  const { browserActions, tools } = JSON.parse(p.stdout);
  assert.deepEqual(Object.keys(browserActions).sort(), ['__inspect__', 'other', 'take_screenshot', 'take_snapshot', 'unmatched']);
  assert.equal(browserActions.__inspect__.calls, 1);
  assert.equal(browserActions.__inspect__.clipped, 0);
  assert.equal(browserActions.take_snapshot.clipped, 1);
  assert.equal(browserActions.take_screenshot.calls, 2);
  assert.equal(browserActions.take_screenshot.images, 1);
  assert.equal(tools.browser.clipped, 1);
  assert.equal(browserActions.other.errors, 1);
  assert.equal(browserActions.unmatched.calls, 0);
  for (const field of ['calls', 'results', 'chars', 'images', 'errors', 'clipped', 'retriesAfterError']) {
    assert.equal(Object.values(browserActions).reduce((sum, action) => sum + action[field], 0), tools.browser[field]);
  }
  assert.doesNotMatch(p.stdout, /PRIVATE-|safe\.jsonl/);
  assert.deepEqual(readdirSync(root), ['safe.jsonl']);
});

test('aggregate count survives missing or partial provider cost metadata', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pi-aggregate-cost-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const base = { input: 17, output: 4, cacheRead: 100000, cacheWrite: 0, totalTokens: 100021 };
  const messages = [
    { ...base },
    { ...base, cost: null },
    { ...base, cost: { input: 0.002 } },
    { input: 20, output: 2, cost: { total: 0.001, totalFromProvider: true } },
  ].map(usage => ({ role: 'assistant', provider: 'PRIVATE-provider', model: 'PRIVATE-model', usage, content: [] }));
  const rows = [
    { type: 'session', timestamp: stamp, cwd: 'PRIVATE-cwd', id: 'PRIVATE-session' },
    ...messages.map(message => ({ type: 'message', timestamp: stamp, message })),
  ];
  writeFileSync(join(root, 'fixture.jsonl'), rows.map(row => JSON.stringify(row)).join('\n') + '\n');

  const result = spawnSync('python3', [audit, '--sessions', root, '--end',
    '2026-12-16T00:00:00+00:00', '--fresh-only', '--summary-json'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE-|fixture\.jsonl/);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.turns, 4);
  assert.equal(summary.turnsAtOrAbove100kContext, 3);
  assert.equal(summary.usage.cacheRead, 300000);
  assert.equal(summary.usage.input, 71);
});
