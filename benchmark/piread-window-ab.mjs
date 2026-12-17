// Run two explicit, trusted local release binaries. No build, install, or network calls.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { accessSync, constants, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_REPLY_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const WARMUPS = 5;

function daemon(binary, cwd) {
  const child = spawn(binary, ['--serve'], {
    cwd,
    env: { HOME: cwd, TMPDIR: cwd, PATH: '/usr/bin:/bin', PI_READ_COMPRESS: '1' },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  let failure;
  child.on('error', (error) => { failure = error; });
  child.stdin.on('error', (error) => { failure = error; });
  const out = child.stdout[Symbol.asyncIterator]();
  let queued = Buffer.alloc(0);
  let closed = false;
  const exit = new Promise((done) => child.once('close', () => { closed = true; done(); }));
  return {
    async run(request) {
      const line = JSON.stringify(request) + '\n';
      const started = performance.now();
      const timer = setTimeout(() => {
        failure = new Error('Daemonic read exceeded 10 seconds');
        child.kill('SIGKILL');
      }, TIMEOUT_MS);
      try {
        child.stdin.write(line);
        while (true) {
          if (failure) throw failure;
          const newline = queued.indexOf(10);
          if (newline >= 0) {
            assert.ok(newline <= MAX_REPLY_BYTES, 'native reply exceeds 2 MiB');
            const raw = queued.subarray(0, newline + 1);
            queued = queued.subarray(newline + 1);
            return { raw, elapsedMs: performance.now() - started };
          }
          assert.ok(queued.length <= MAX_REPLY_BYTES, 'native reply exceeds 2 MiB');
          const next = await out.next();
          if (failure) throw failure;
          assert.ok(!next.done, 'native daemon stopped before completing an NDJSON reply');
          queued = queued.length ? Buffer.concat([queued, next.value]) : next.value;
        }
      } finally { clearTimeout(timer); }
    },
    async close() {
      if (closed) return;
      child.stdin.end();
      const timer = setTimeout(() => child.kill('SIGKILL'), 500);
      try { await exit; } finally { clearTimeout(timer); }
    },
  };
}

function fixtures(root) {
  const many = join(root, 'many.txt');
  const giantPrefix = join(root, 'giant-prefix.txt');
  const giantSuffix = join(root, 'giant-suffix.txt');
  const octets = join(root, 'octets.txt');
  const rows = Buffer.alloc(200_000 * 58);
  for (let i = 0; i < 200_000; i++) {
    const line = `row ${String(i).padStart(8, '0')} abcdefghijklmnopqrstuvwxyz 0123456789 needle\n`;
    assert.equal(rows.write(line, i * 58, 58, 'ascii'), 58);
  }
  writeFileSync(many, rows);
  const giant = Buffer.alloc(32 * 1024 * 1024, 'x');
  const prefix = Buffer.from('alpha\nbeta\n');
  const suffix = Buffer.from('\nalpha\nbeta');
  writeFileSync(giantPrefix, Buffer.concat([giant, suffix]));
  writeFileSync(giantSuffix, Buffer.concat([prefix, giant]));
  const malformed = Buffer.from([97, 10, 0, 255, 10, 98, 10]);
  writeFileSync(octets, malformed);
  return [
    ['head', many, rows.length, { offset: 1, limit: 30 }],
    ['mid', many, rows.length, { offset: 100000, limit: 30 }],
    ['deep', many, rows.length, { offset: 195000, limit: 30 }],
    ['deep-unbounded', many, rows.length, { offset: 195000 }],
    ['past-eof', many, rows.length, { offset: 250000, limit: 30 }, false],
    ['giant-prefix', giantPrefix, giant.length + suffix.length, { offset: 2, limit: 2 }],
    ['giant-suffix', giantSuffix, prefix.length + giant.length, { offset: 1, limit: 2 }],
    ['malformed-nul', octets, malformed.length, { offset: 1, limit: 1 }],
  ];
}

function verifyPair(left, right, id, ok, name) {
  assert.ok(left.equals(right), `${name}, request ${id}: NDJSON replies differ (${left.length} vs ${right.length} B)`);
  const parsed = JSON.parse(left);
  assert.equal(parsed.id, id, `${name}: incorrect echoed id`);
  assert.equal(parsed.ok, ok, `${name}: unexpected result status`);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

export async function benchmark(before, after, pairs = 60) {
  assert.ok(isAbsolute(before) && isAbsolute(after), 'provide both absolute binary paths');
  assert.ok(Number.isInteger(pairs) && pairs >= 1 && pairs <= 200, 'pairs must be an integer from 1 through 200');
  for (const binary of [before, after]) accessSync(binary, constants.X_OK);
  const root = mkdtempSync(join(tmpdir(), 'piread-window-ab-'));
  const arms = [];
  try {
    const cases = fixtures(root);
    arms.push(daemon(before, root), daemon(after, root));
    let id = 0;
    const results = [];
    for (const [name, path, inputBytes, options, ok = true] of cases) {
      const samples = [[], []];
      const sizes = [];
      for (let i = 0; i < pairs + WARMUPS; i++) {
        const request = { id: ++id, path, ...options };
        const row = [];
        for (const arm of i % 2 ? [1, 0] : [0, 1]) row[arm] = await arms[arm].run(request);
        verifyPair(row[0].raw, row[1].raw, id, ok, name);
        if (i >= WARMUPS) {
          row.forEach(({ elapsedMs }, arm) => samples[arm].push(elapsedMs));
          sizes.push(row[0].raw.length);
        }
      }
      const [beforeMs, afterMs] = samples.map((values) => Number(median(values).toFixed(3)));
      results.push({ fixture: name, inputBytes, medianReplyBytes: median(sizes), beforeMs, afterMs });
    }
    return { schema: 'piread-window-ab/1', pairs, warmups: WARMUPS, exactReplyParity: true, results };
  } finally {
    await Promise.all(arms.map((arm) => arm.close()));
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [before, after, pairs = '60'] = process.argv.slice(2);
    assert.ok(before && after && process.argv.length <= 5,
      'Usage: node benchmark/piread-window-ab.mjs /absolute/before /absolute/after [pairs]');
    console.log(JSON.stringify(await benchmark(before, after, Number(pairs)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
