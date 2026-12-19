// Offline fault injection. Only this test's scratch children get an IPC fd.
import assert from 'node:assert/strict';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';

const cp = createRequire(import.meta.url)('node:child_process');
const spawn = cp.spawn;
const dir = mkdtempSync(join(tmpdir(), 'native-mutation-'));
const shim = join(dir, 'shim.cjs');
const file = join(dir, 'target');
const control = join(dir, 'control');
const marker = join(dir, 'attempts');
const ctx = { cwd: dir };
const children = new Set();
let events = [];
let phase, notify;

writeFileSync(shim, `#!${process.execPath}
const { createInterface } = require('node:readline');
const { appendFileSync } = require('node:fs');
const { PHASE, MARKER } = process.env;
const [mode] = process.argv.slice(2);
const send = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
if (PHASE === 'bash-replay') {
  const run = () => appendFileSync(MARKER, 'bash\\n');
  if (mode === '--serve') createInterface({ input: process.stdin }).once('line', () => { run(); process.exit(0); });
  else { run(); send({ ok: true, text: 'replayed', exit_code: 0 }); }
} else if (PHASE === 'bash-split' || PHASE === 'bash-nonzero') {
  createInterface({ input: process.stdin }).on('line', (line) => {
    const { id } = JSON.parse(line);
    const final = { id, ok: true, exit_code: PHASE === 'bash-nonzero' ? 7 : 0, text: PHASE === 'bash-nonzero' ? 'ascii' : 'café' };
    if (PHASE === 'bash-nonzero') { send(final); return; }
    let next;
    process.on('message', function advance() { const f = next; next = undefined; f(); });
    const split = (frame, after = () => {}) => {
      const bytes = Buffer.from(JSON.stringify(frame) + '\\n');
      const boundary = bytes.indexOf(0xc3) + 1;
      next = () => process.stdout.write(bytes.subarray(boundary), after);
      process.stdout.write(bytes.subarray(0, boundary));
    };
    split({ id, partial: true, text: 'café' }, () => split(final));
  });
}
`);
chmodSync(shim, 0o700);
cp.spawn = function (bin, args, opts) {
  if (bin !== shim) return spawn.call(this, bin, args, opts);
  events.push({ launch: args[0] });
  const child = spawn.call(this, bin, args, { ...opts, stdio: [...opts.stdio, 'ipc'], env: { ...process.env, ...opts.env, PHASE: phase, MARKER: marker } });
  children.add(child);
  child.on('close', () => children.delete(child));
  child.on('message', () => notify?.(child));
  if (phase === 'bash-split') {
    const push = child.stdout.push;
    child.stdout.push = function (chunk, ...rest) {
      const result = push.call(this, chunk, ...rest);
      if (Buffer.isBuffer(chunk) && chunk[chunk.length - 1] === 0xc3) child.send('next');
      return result;
    };
  }
  if (args[0] === '--serve') {
    const write = child.stdin.write;
    child.stdin.write = function (data, ...rest) {
      events.push({ request: JSON.parse(data) });
      return write.call(this, data, ...rest);
    };
  }
  return child;
};
syncBuiltinESMExports();

const tools = {};
const resets = [];
for (const name of ['superbash']) {
  const mod = await import(`../../extensions/${name}/index.ts`);
  mod.default({ on() {}, registerTool(def) { tools[name] = def; } });
  if (mod.__resetDaemonForTest) resets.push(mod.__resetDaemonForTest);
}
const text = r => r.content.map(p => p.text).join('');
let id = 0;
const call = (name, input, signal, update) => tools[name].execute(String(++id), input, signal, update, ctx);
const outcome = p => p.then(r => text(r), e => `ERROR: ${e.message}`);
const attempts = () => readFileSync(marker, 'utf8').trim().split('\n').filter(Boolean);
function use(mode) {
  phase = mode;
  events = [];
  writeFileSync(marker, '');
  writeFileSync(file, 'anchor');
  writeFileSync(control, '');
}
function ipcTest(name, fn) {
  test(name, { timeout: 5000 }, async (t) => {
    const saved = process.env.SUPERBASH_BIN;
    process.env.SUPERBASH_BIN = shim;
    try {
      await fn(t);
    } finally {
      for (const child of children) child.kill('SIGKILL');
      for (const reset of resets) reset();
      if (saved === undefined) delete process.env.SUPERBASH_BIN;
      else process.env.SUPERBASH_BIN = saved;
      notify = undefined;
    }
  });
}

test.after(() => {
  cp.spawn = spawn;
  syncBuiltinESMExports();
  for (const path of [shim, file, control, marker]) unlinkSync(path);
  rmdirSync(dir);
});

ipcTest('MS-1 lost reply is not replayed; a distinct call restarts', async (t) => {
  const count = process.env.PI_MUTATION_FAILURE_SAMPLES === '20' ? 20 : 1;
  const samples = [];
  for (let i = 0; i < count; i++) {
    use('bash-replay');
    const start = performance.now();
    const lost = await outcome(call('superbash', { command: 'printf scratch' }));
    samples.push({ ms: performance.now() - start, lost, bytes: Buffer.byteLength(lost), effects: attempts(), launches: events.filter(e => e.launch).map(e => e.launch) });
  }
  phase = 'bash-nonzero';
  const next = await outcome(call('superbash', { command: 'exit 7' }));
  assert.match(next, /ascii[\s\S]*7/);
  t.diagnostic(JSON.stringify({ samples, callerRetries: 0, distinctFollowUps: 1 }));
  for (const s of samples) {
    assert.match(s.lost, /outcome unknown/i, JSON.stringify(s));
    assert.deepEqual(s.effects, ['bash']);
    assert.deepEqual(s.launches, ['--serve']);
  }
});

ipcTest('MS-1 missing executable is a startup availability error', async () => {
  use('bash-nonzero');
  process.env.SUPERBASH_BIN = join(dir, 'missing');
  const result = await outcome(call('superbash', { command: 'printf scratch' }));
  assert.match(result, /^ERROR: .*native (?:daemon )?unavailable/i);
  assert.doesNotMatch(result, /outcome unknown/i);
  assert.deepEqual(attempts(), []);
});

ipcTest('MS-5 split UTF-8 survives in both streaming and final frames', async () => {
  use('bash-split');
  const updates = [];
  const final = await outcome(call('superbash', { command: 'printf utf8' }, undefined, r => updates.push(text(r))));
  assert.deepEqual({ updates, final }, { updates: ['', 'café'], final: 'café' });
});
