// Offline fault injection. Only this test's scratch children get an IPC fd.
import assert from 'node:assert/strict';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { withFileMutationQueue } from '@earendil-works/pi-coding-agent';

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
let phase, realEdit, notify;

writeFileSync(shim, `#!${process.execPath}
const { createInterface } = require('node:readline');
const { spawnSync } = require('node:child_process');
const { appendFileSync, writeFileSync } = require('node:fs');
const { PHASE, REAL_EDIT, MARKER } = process.env;
const [mode, path] = process.argv.slice(2);
const send = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
const edit = (r) => {
  appendFileSync(MARKER, 'edit\\n');
  const result = spawnSync(REAL_EDIT, ['--path', r.resolved ?? path], { input: JSON.stringify(r), encoding: 'utf8' });
  return JSON.parse(result.stdout);
};
const hold = (release) => {
  process.on('message', (m) => { if (m === 'release') release(); });
  process.send('held');
};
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
} else if (mode !== '--serve' && PHASE.startsWith('write-')) {
  const chunks = [];
  process.stdin.on('data', (chunk) => chunks.push(chunk));
  process.stdin.on('end', () => {
    const content = Buffer.concat(chunks);
    const finish = () => {
      writeFileSync(path, content);
      send({ ok: true, path, bytes: content.length });
      process.disconnect();
    };
    if (content.toString() === 'first') hold(finish);
    else finish();
  });
} else {
  createInterface({ input: process.stdin }).on('line', (line) => {
    const r = JSON.parse(line);
    const finish = () => send({ ...edit(r), id: r.id });
    if (PHASE === 'edit-lost' && mode === '--serve') { edit(r); process.exit(0); }
    else if ((PHASE === 'edit-malformed' || PHASE === 'edit-wait-exit') && mode === '--serve') { edit(r); process.stdout.write('{bad}\\n'); }
    else if (PHASE === 'edit-abort' && r.edits[0].newText === 'anchor-first') hold(finish);
    else { finish(); if (mode !== '--serve') { if (PHASE === 'edit-unsent-exit') process.exitCode = 1; process.disconnect(); } }
  });
}
`);
chmodSync(shim, 0o700);
cp.spawn = function (bin, args, opts) {
  if (bin !== shim) return spawn.call(this, bin, args, opts);
  events.push({ launch: args[0] });
  if (['edit-unsent', 'edit-unsent-exit'].includes(phase) && args[0] === '--serve') return spawn.call(this, join(dir, 'missing'), args, opts);
  const child = spawn.call(this, bin, args, { ...opts, stdio: [...opts.stdio, 'ipc'], env: { ...process.env, ...opts.env, PHASE: phase, MARKER: marker, REAL_EDIT: realEdit ?? '' } });
  if ((phase === 'edit-wait-exit' && args[0] === '--serve') ||
      (phase === 'write-timeout' && events.length === 1)) {
    // Hold termination itself until the parent has inspected the queue.
    const kill = child.kill.bind(child);
    child.kill = signal => {
      child.kill = kill;
      events.push({ termination: signal });
      notify?.(child);
      return true;
    };
  }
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
for (const name of ['superbash', 'piedit', 'piwrite']) {
  const mod = await import(`../../extensions/${name}/index.ts`);
  mod.default({ on() {}, registerTool(def) { tools[name] = def; } });
  if (mod.__resetDaemonForTest) resets.push(mod.__resetDaemonForTest);
}
const text = r => r.content.map(p => p.text).join('');
let id = 0;
const call = (name, input, signal, update) => tools[name].execute(String(++id), input, signal, update, ctx);
const outcome = p => p.then(r => text(r), e => `ERROR: ${e.message}`);
const edit = (newText, signal, oldText = 'anchor') => outcome(call('piedit', { path: file, edits: [{ oldText, newText }] }, signal));
const write = (content, path = file, signal) => outcome(call('piwrite', { path, content }, signal));
const attempts = () => readFileSync(marker, 'utf8').trim().split('\n').filter(Boolean);
function use(mode) {
  phase = mode;
  events = [];
  writeFileSync(marker, '');
  writeFileSync(file, 'anchor');
  writeFileSync(control, '');
}
function held() { return new Promise(resolveHeld => { notify = resolveHeld; }); }
function ipcTest(name, fn) {
  test(name, { timeout: 5000 }, async (t) => {
    const saved = [process.env.SUPERBASH_BIN, process.env.PI_EDIT_BIN, process.env.PI_WRITE_BIN];
    realEdit = resolve(saved[1] ?? 'bin/piedit');
    process.env.SUPERBASH_BIN = process.env.PI_EDIT_BIN = process.env.PI_WRITE_BIN = shim;
    try {
      await fn(t);
    } finally {
      for (const child of children) child.kill('SIGKILL');
      for (const reset of resets) reset();
      for (const [i, key] of ['SUPERBASH_BIN', 'PI_EDIT_BIN', 'PI_WRITE_BIN'].entries()) {
        if (saved[i] === undefined) delete process.env[key];
        else process.env[key] = saved[i];
      }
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

for (const mode of ['edit-lost', 'edit-malformed']) {
  ipcTest(`MS-2 ${mode} never repeats a mutation`, async () => {
    use(mode);
    const result = await edit('anchor+');
    const observed = { result, bytes: readFileSync(file, 'utf8'), effects: attempts(), launches: events.filter(e => e.launch).map(e => e.launch) };
    assert.match(result, /outcome unknown/i, JSON.stringify(observed));
    assert.deepEqual(observed.effects, ['edit']);
    assert.equal(observed.bytes, 'anchor+');
    assert.deepEqual(observed.launches, ['--serve']);
  });
}

ipcTest('MS-2 a proven unsent startup failure falls back exactly once', async () => {
  use('edit-unsent');
  assert.match(await edit('anchor+'), /^Successfully/);
  assert.deepEqual(attempts(), ['edit']);
  assert.deepEqual(events.map(e => e.launch), ['--serve', '--path']);
  assert.equal(readFileSync(file, 'utf8'), 'anchor+');
});

ipcTest('MS-2 a failed one-shot exit cannot claim edit success', async () => {
  use('edit-unsent-exit');
  assert.match(await edit('anchor+'), /outcome unknown/i);
  assert.deepEqual(attempts(), ['edit']);
  assert.equal(readFileSync(file, 'utf8'), 'anchor+');
});

ipcTest('MS-2 valid edit rejection keeps contents and is never retried', async () => {
  use('edit-valid');
  writeFileSync(file, 'anchor\nanchor');
  assert.match(await edit('unused'), /ERROR: .*2 occurrences/i);
  assert.equal(readFileSync(file, 'utf8'), 'anchor\nanchor');
  assert.deepEqual(attempts(), ['edit']);
});

ipcTest('MS-3 aborted edit stays queued until its authoritative reply', async () => {
  use('edit-abort');
  const abort = new AbortController();
  abort.abort();
  assert.match(await edit('never', abort.signal), /aborted/i);
  assert.deepEqual(events, []);
  const active = new AbortController();
  const ready = held();
  const first = edit('anchor-first', active.signal);
  const worker = await ready;
  active.abort();
  const second = edit('anchor-second');
  // The SDK serializes queue registration; this distinct-path entry proves
  // the second call has completed registration without requiring a sleep.
  await withFileMutationQueue(control, async () => {});
  await setImmediate();
  const early = events.filter(e => e.request).map(e => e.request.edits[0].newText);
  worker.send('release');
  assert.match(await first, /aborted.*Reread the file before retrying/i);
  const secondResult = await second;
  assert.deepEqual(early, ['anchor-first'], JSON.stringify({ early, secondResult, bytes: readFileSync(file, 'utf8') }));
  assert.match(secondResult, /^Successfully/);
  assert.equal(readFileSync(file, 'utf8'), 'anchor-second-first');
});

ipcTest('MS-3 broken edit transport keeps the lock until the worker exits', async () => {
  use('edit-wait-exit');
  const ready = held();
  const first = edit('anchor+');
  const worker = await ready;
  phase = 'edit-valid';
  const second = edit('anchor-second');
  await withFileMutationQueue(control, async () => {});
  await setImmediate();
  const early = events.filter(e => !e.termination).map(e => e.launch ?? e.request.edits[0].newText);
  worker.kill('SIGKILL');
  assert.match(await first, /outcome unknown/i);
  assert.match(await second, /^Successfully/);
  assert.deepEqual(early, ['--serve', 'anchor+']);
  assert.equal(readFileSync(file, 'utf8'), 'anchor-second+');
});

ipcTest('MS-3 an abort cannot hide an uncertain edit outcome', async () => {
  use('edit-wait-exit');
  const controller = new AbortController();
  const ready = held();
  const first = edit('anchor+', controller.signal);
  const worker = await ready;
  controller.abort();
  worker.kill('SIGKILL');
  assert.match(await first, /outcome unknown.*Reread the file/i);
  assert.deepEqual(attempts(), ['edit']);
  assert.equal(readFileSync(file, 'utf8'), 'anchor+');
});

for (const cause of ['abort', 'process error', 'timeout']) {
  ipcTest(`MS-4 write ${cause} cannot release a live worker's slot`, async (t) => {
    use(cause === 'timeout' ? 'write-timeout' : 'write-cancel');
    if (cause === 'timeout') t.mock.timers.enable({ apis: ['setTimeout'] });
    const controller = new AbortController();
    const queued = new AbortController();
    const ready = held();
    const first = write('first', file, controller.signal);
    const worker = await ready;
    if (cause === 'abort') controller.abort();
    else if (cause === 'process error') worker.emit('error', new Error('injected worker error'));
    else {
      t.mock.timers.tick(15_000);
      assert.equal(events.at(-1).termination, 'SIGKILL');
      t.mock.timers.reset();
    }
    const cancelled = write('never', file, queued.signal);
    queued.abort();
    const next = write('second');
    assert.match(await write('free', control), /^Successfully/);
    const launches = () => events.flatMap(e => e.launch ? [e.launch] : []);
    const early = launches();
    worker.send('release');
    const expected = { abort: /aborted/i, 'process error': /injected worker error/, timeout: /timed out/ };
    const firstResult = await first;
    assert.match(firstResult, expected[cause]);
    assert.match(firstResult, /check file contents before retrying/i);
    assert.match(await cancelled, /aborted/i);
    assert.match(await next, /^Successfully/);
    assert.deepEqual(early, ['--path', '--path']);
    assert.deepEqual(launches(), ['--path', '--path', '--path']);
    assert.equal(readFileSync(file, 'utf8'), 'second');
  });
}

for (const next of ['write', 'edit']) {
  ipcTest(`MS-4 first write serializes with next ${next} on the same SDK queue`, async () => {
    use(`write-${next}`);
    const ready = held();
    const first = write('first');
    const worker = await ready;
    const second = next === 'write' ? write('second') : edit('second', undefined, 'first');
    assert.match(await write('free', control), /^Successfully/);
    await withFileMutationQueue(control, async () => {});
    await setImmediate();
    const early = events.map(e => e.launch ?? e.request?.edits?.[0].newText);
    worker.send('release');
    assert.match(await first, /^Successfully/);
    const result = await second;
    assert.deepEqual(early, ['--path', '--path'], JSON.stringify({ early, result, bytes: readFileSync(file, 'utf8') }));
    assert.match(result, /^Successfully/);
    assert.equal(readFileSync(file, 'utf8'), 'second');
    assert.equal(readFileSync(control, 'utf8'), 'free');
  });
}
