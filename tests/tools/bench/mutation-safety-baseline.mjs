import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

// Run in an isolated checkout with all four PI_*_BIN overrides set to
// test-local binaries. Arguments: scratch fixture dir, JSON path, installed
// stock Pi 1.10.0 dist/index.js path. No Pi session or model calls.
const [cwd, output, installed] = process.argv.slice(2);
assert.ok(cwd && output && installed, 'expected scratch cwd, JSON output, and stock SDK entry point');
for (const key of ['PI_BASH_BIN', 'PI_EDIT_BIN', 'PI_READ_BIN', 'PI_WRITE_BIN']) assert.ok(process.env[key], `set ${key} to a test-local binary`);
mkdirSync(cwd, { recursive: true });
const ctx = { cwd, sessionManager: { getSessionId: () => 'offline-fixture', getSessionFile: () => undefined } };
const sdk = await import('@earendil-works/pi-coding-agent');
const stock = await import(installed);
const arms = [
  ['native', null], ['stock-pi-1.10.0', stock], ['repo-sdk-1.5.2', sdk],
];
const mods = {};
for (const [kind, name] of Object.entries({ Bash: 'pibash', Read: 'piread', Edit: 'piedit', Write: 'piwrite' })) {
  const mod = await import(`../../../extensions/${name}/index.ts`);
  let tool;
  mod.default({ on() {}, registerTool(def) { tool = def; } });
  mods[kind] = { tool, reset: mod.__resetDaemonForTest };
}
const body = readFileSync(new URL('../../fixtures/bench/read-corpus.txt', import.meta.url), 'utf8');
const mid = Array.from({ length: 200 }, (_, i) => `line${String(i).padStart(4, '0')}`).join('\n') + '\n';
const cases = [
  { id: 'bash-utf8', kind: 'Bash', params: { command: "printf 'café 雪\\n'" }, text: 'café 雪\n' },
  { id: 'read-corpus', kind: 'Read', setup: body, params: { path: 'target' }, text: body },
  { id: 'edit-mid-exact', kind: 'Edit', setup: mid, params: { path: 'target', edits: [{ oldText: 'line0100', newText: 'CHANGED' }] }, final: mid.replace('line0100', 'CHANGED') },
  ...[4096, 1048576].map(size => {
    const content = 'é'.repeat(size / 2);
    return { id: `write-${size}`, kind: 'Write', setup: '', params: { path: 'target', content }, final: content };
  }),
];
const rows = [];
const summaries = [];
let call = 0;
let primeCalls = 0;
for (const c of cases) {
  const expectedByArm = new Map();
  const tools = arms.map(([, api]) => api ? api[`create${c.kind}Tool`](cwd) : mods[c.kind].tool);
  for (const [phase, n] of [['cold/fresh', 20], ['warm/repeated', 60]]) {
    const path = join(cwd, 'target');
    if (phase === 'warm/repeated' && mods[c.kind].reset) {
      mods[c.kind].reset();
      if (c.setup !== undefined) writeFileSync(path, c.setup);
      await tools[0].execute('prime', c.params, undefined, undefined, ctx);
      primeCalls++;
    }
    const expect = c.kind === 'Write' ? 'Successfully wrote to target' : c.text;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < arms.length; j++) {
        const k = (i + j) % arms.length;
        const [arm] = arms[k];
        if (k === 0 && phase === 'cold/fresh') mods[c.kind].reset?.();
        if (c.setup !== undefined) writeFileSync(path, c.setup);
        const start = performance.now();
        const result = await tools[k].execute(`sample-${++call}`, c.params, undefined, undefined, ctx);
        const ms = performance.now() - start;
        assert.equal(Boolean(result.isError), false);
        const text = result.content.filter(x => x.type === 'text').map(x => x.text).join('');
        if (expect !== undefined) assert.equal(text, expect, `${c.id}/${arm}`);
        if (c.kind === 'Edit') assert.match(text, /Successfully replaced/);
        if (!expectedByArm.has(arm)) expectedByArm.set(arm, text);
        assert.equal(text, expectedByArm.get(arm));
        if (c.final !== undefined) assert.deepEqual(readFileSync(path), Buffer.from(c.final));
        rows.push({ case: c.id, arm, phase, i, ms, bytes: Buffer.byteLength(text), lines: text.length ? text.trimEnd().split('\n').length : 0 });
      }
    }
    for (const [arm] of arms) {
      const s = rows.filter(r => r.case === c.id && r.arm === arm && r.phase === phase);
      const ms = s.map(r => r.ms).sort((a, b) => a - b);
      summaries.push({ case: c.id, phase, arm, n: s.length, p50: ms[Math.ceil(n * .5) - 1], p95: ms[Math.ceil(n * .95) - 1], bytes: s[0].bytes, lines: s[0].lines });
    }
  }
  mods[c.kind].reset?.();
  assert.equal(new Set(expectedByArm.values()).size, 1, `${c.id} result parity`);
}
const stockQueue = [];
for (const [arm, api] of arms.slice(1)) {
  for (const next of ['write', 'edit']) {
    const path = join(cwd, 'target');
    writeFileSync(path, 'initial');
    let entered, release;
    const started = new Promise(resolve => { entered = resolve; });
    const barrier = new Promise(resolve => { release = resolve; });
    const events = [];
    const tool = api.createWriteTool(cwd, { operations: {
      async mkdir(dir) { mkdirSync(dir, { recursive: true }); },
      async writeFile(file, content) {
        if (content === 'first') { entered(); await barrier; }
        events.push(content);
        writeFileSync(file, content);
      },
    } });
    const first = tool.execute('first', { path, content: 'first' });
    await started;
    const second = next === 'write'
      ? tool.execute('second', { path, content: 'second' })
      : api.createEditTool(cwd).execute('second', { path, edits: [{ oldText: 'first', newText: 'second' }] });
    // Capture rejection immediately so an early edit fails as evidence.
    const observed = second.then(() => 'ok', e => String(e));
    await tool.execute('control', { path: 'control', content: 'free' });
    const beforeRelease = { events: [...events], bytes: readFileSync(path, 'utf8') };
    release();
    await first;
    assert.equal(await observed, 'ok');
    assert.deepEqual(beforeRelease, { events: ['free'], bytes: 'initial' });
    assert.equal(readFileSync(path, 'utf8'), 'second');
    stockQueue.push({ arm, next, beforeRelease, final: 'second' });
  }
}
writeFileSync(output, JSON.stringify({ timedInvocations: call, primeCalls, callerRetries: 0, continuationReads: 0, summaries, rows, stockQueue }, null, 2) + '\n');
