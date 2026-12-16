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
