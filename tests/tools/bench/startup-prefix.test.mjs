import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bytes, compare, measurePrompt, parseSession, replayPrompt, startup } from './startup-prefix.mjs';
import { isolatedAgentEnv } from './isolated-agent.mjs';

const script = fileURLToPath(new URL('./startup-prefix.mjs', import.meta.url));
const stamp = '2026-12-04T00:00:00.000Z';
const read = { name: 'read', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } };
const wide = { name: 'wide', description: 'ü', parameters: {} };
const first = {
  type: 'message', id: 'e2', parentId: 'e1', timestamp: stamp,
  message: { role: 'system', content: '', timestamp: 0,
    sections: { preamble: 'You are pi.\n', tools: '<tools>\n- read: x\n</tools>', cwd: '<cwd>\n/\u00fc\n</cwd>' },
    toolsAdded: [read, wide] },
};
const patch = { type: 'message', id: 'e4', parentId: 'e3', timestamp: stamp,
  message: { role: 'system', content: '', timestamp: 2, sections: { tools: '<tools>\n</tools>' }, toolsRemoved: [{ name: 'read' }] } };
const entries = [
  { type: 'session', version: 3, id: 's1', timestamp: stamp, cwd: '/x' },
  { type: 'message', id: 'e3', parentId: 'e2', timestamp: stamp, message: { role: 'user', content: 'hi', timestamp: 1 } },
];
const session = [{ ...entries[0] }, { ...entries[0], type: 'model_change' }, first, entries[1], patch,
  { type: 'message', id: 'e5', parentId: 'e4', timestamp: stamp, message: { role: 'assistant', content: [{ type: 'text', text: 'Done' }], timestamp: 3 } }];

function scratch(t) {
  const root = mkdtempSync(join(tmpdir(), 'startup-prefix-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('live fixture isolates credentials and disables network startup', (t) => {
  const root = scratch(t);
  const env = isolatedAgentEnv(root);
  assert.equal(env.HOME, root);
  assert.equal(env.PI_OFFLINE, '1');
  assert.equal(env.PI_CODING_AGENT_DIR, join(root, 'agent'));
  assert.equal(existsSync(join(env.PI_CODING_AGENT_DIR, 'auth.json')), false);
  assert.equal(existsSync(join(env.PI_CODING_AGENT_DIR, 'settings.json')), true);
});

test('offline Pi prefers the installed CLI but retains the npm fallback', (t) => {
  const root = scratch(t);
  const npmBin = fileURLToPath(new URL('../../../node_modules/.bin', import.meta.url));
  const installedBin = join(root, 'installed-bin');
  const env = isolatedAgentEnv(root, [npmBin, installedBin, npmBin].join(delimiter));
  assert.deepEqual(env.PATH.split(delimiter), [installedBin, npmBin]);
  assert.equal(isolatedAgentEnv(scratch(t), '').PATH, npmBin);
});

test('bytes counts UTF-8, not code points', () => {
  assert.equal(bytes('\u00fc'), 2);
  assert.equal(bytes('a\n'), 2);
});

test('measurePrompt reports each section text and each tool definition separately', () => {
  const m = measurePrompt(first.message);
  assert.deepEqual(m.sections, [
    { name: 'preamble', bytes: 12 }, { name: 'tools', bytes: 26 }, { name: 'cwd', bytes: 16 },
  ]);
  assert.deepEqual(m.tools, [
    { name: 'read', bytes: Buffer.byteLength(JSON.stringify(read)) },
    { name: 'wide', bytes: Buffer.byteLength(JSON.stringify(wide)) },
  ]);
  assert.equal(m.sectionBytes, 54);
  assert.equal(m.toolBytes, m.tools[0].bytes + m.tools[1].bytes);
  assert.equal(m.totalBytes, m.sectionBytes + m.toolBytes);
});

test('startup measures the first system message only', () => {
  const m = startup(session);
  assert.deepEqual(m.tools.map(({ name }) => name), ['read', 'wide']);
  assert.equal(m.sections.find(({ name }) => name === 'tools').bytes, 26);
  assert.throws(() => startup(entries), /No system message/);
  assert.throws(() => parseSession('{"a":1}'), /unfinished/);
  assert.deepEqual(parseSession('{"a":1}\n'), [{ a: 1 }]);
});

test('replayPrompt applies later section patches and tool changes in order', () => {
  const { sections, tools, messages } = replayPrompt(session);
  assert.equal(messages, 2);
  assert.deepEqual(sections, [['preamble', 'You are pi.\n'], ['tools', '<tools>\n</tools>'], ['cwd', '<cwd>\n/\u00fc\n</cwd>']]);
  assert.deepEqual(tools, [wide]);
  assert.deepEqual(measurePrompt({ sections: Object.fromEntries(sections), toolsAdded: tools }).tools, [{ name: 'wide', bytes: Buffer.byteLength(JSON.stringify(wide)) }]);
  assert.throws(() => replayPrompt(entries), /No system message/);
});

test('compare lists every name from both sides and the total', () => {
  const baseline = measurePrompt(first.message);
  const now = measurePrompt({ sections: { preamble: 'You are pi!\n' }, toolsAdded: [wide] });
  const rows = compare(now, baseline);
  assert.deepEqual(rows, [
    { name: 'section preamble', baseline: 12, now: 12, delta: 0 },
    { name: 'section tools', baseline: 26, now: 0, delta: -26 },
    { name: 'section cwd', baseline: 16, now: 0, delta: -16 },
    { name: 'tool read', baseline: baseline.tools[0].bytes, now: 0, delta: -baseline.tools[0].bytes },
    { name: 'tool wide', baseline: baseline.tools[1].bytes, now: baseline.tools[1].bytes, delta: 0 },
    { name: 'total', baseline: baseline.totalBytes, now: now.totalBytes, delta: now.totalBytes - baseline.totalBytes },
  ]);
});

test('CLI measures a session file offline and compares against a baseline', (t) => {
  const root = scratch(t);
  const file = join(root, 's.jsonl');
  writeFileSync(file, session.map((entry) => `${JSON.stringify(entry)}\n`).join(''));
  const out = join(root, 'out.json');
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const measured = run('--session', file, '--json', out);
  assert.equal(measured.status, 0, measured.stderr);
  const saved = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(saved.totalBytes, startup(session).totalBytes);
  assert.equal(saved.sections.length, 3);
  assert.match(measured.stdout, /section preamble\s+12 B/);
  assert.match(measured.stdout, /tool wide\s+\d+ B/);

  const same = join(root, 'same.json');
  writeFileSync(same, JSON.stringify(saved));
  assert.equal(run('--session', file, '--baseline', same).status, 0);
  const smaller = join(root, 'smaller.json');
  writeFileSync(smaller, JSON.stringify(measurePrompt({ sections: { preamble: 'You are pi.\n' }, toolsAdded: [read] })));
  const grew = run('--session', file, '--baseline', smaller);
  assert.equal(grew.status, 1);
  assert.match(grew.stdout, /total\s+\d+ → \d+ \(\+\d+\)/);
});

test('live run starts Pi once with the scripted provider and measures the rendered prefix', (t) => {
  const root = scratch(t);
  const out = join(root, 'live.json');
  const live = spawnSync(process.execPath, [script, '--json', out], { encoding: 'utf8', timeout: 120_000 });
  assert.equal(live.status, 0, live.stderr);
  const m = JSON.parse(readFileSync(out, 'utf8'));
  const sections = m.sections.map(({ name }) => name);
  for (const name of ['preamble', 'tools', 'rules', 'docs', 'project_context', 'cwd']) assert.ok(sections.includes(name), `missing section ${name}: ${sections}`);
  assert.ok(m.sections.find(({ name }) => name === 'docs').bytes < 700, 'Pi docs guidance should remain compact');
  const tools = m.tools.map(({ name }) => name).sort();
  assert.deepEqual(tools, ['superbash'], 'the default configuration exposes only superbash');
  assert.equal(m.totalBytes, m.sectionBytes + m.toolBytes);
  assert.ok(m.totalBytes > 4_000 && m.totalBytes < 40_000, `implausible prefix ${m.totalBytes} B`);
  assert.match(live.stdout, /sections [\d,]+ B \+ tools [\d,]+ B = [\d,]+ B/);
});
