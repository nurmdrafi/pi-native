import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scrubBashText } from '../../extensions/permission-gate/rules/output-scrub.ts';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'gate-scrub-test-'));
  const files = [];
  const oldTmp = process.env.TMPDIR;
  process.env.TMPDIR = dir;
  t.after(() => {
    if (oldTmp === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = oldTmp;
    for (const file of files) unlinkSync(file);
    // macOS command-line developer tool shims can cache this file in TMPDIR.
    const developerCache = join(dir, 'xcrun_db');
    if (existsSync(developerCache)) unlinkSync(developerCache);
    const spills = join(dir, 'pgate-spill');
    if (existsSync(spills)) rmdirSync(spills);
    rmdirSync(dir);
  });
  return {
    dir,
    write(name, content) {
      const path = join(dir, name);
      writeFileSync(path, content);
      files.push(path);
      return path;
    },
    recover(preview) {
      const path = /^\[Full output before scrub: (.+)\]$/m.exec(preview)?.[1];
      assert.ok(path, preview);
      files.push(path);
      assert.equal(statSync(path).mode & 0o777, 0o600);
      assert.ok(Buffer.byteLength(preview) <= 2048);
      assert.ok(preview.split('\n').length <= 40);
      return readFileSync(path, 'utf8');
    },
  };
}

function scrub(command, text) {
  const blocks = [{ type: 'text', text }];
  scrubBashText(blocks, command);
  return blocks[0].text;
}

function run(executable, args, cwd, status) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const out = spawnSync(executable, args, { cwd, env, encoding: 'utf8' });
  assert.equal(out.status, status, out.error?.message ?? out.stderr ?? out.stdout);
  return out.stdout + out.stderr;
}

function baseline(prefix) {
  return Array.from({ length: 34 }, (_, i) => `${prefix} ${i} ${i === 4 ? 'error' : i === 17 ? 'needed-middle' : 'ordinary'}`).join('\n');
}

test('Git and search output retain the middle, including a real nonzero Git diff', (t) => {
  const f = fixture(t);
  for (const [command, prefix] of [['git diff', '+const entry'], ['rg entry', 'src/file.ts:']]) {
    const raw = baseline(prefix);
    assert.equal(Buffer.byteLength(raw), 841);
    assert.equal(scrub(command, raw), raw);
  }
  f.write('old', 'old\n');
  f.write('new', baseline('entry') + '\n');
  const diff = 'git diff --no-index --exit-code old new';
  const raw = run('git', diff.split(' ').slice(1), f.dir, 1) + '\n\nCommand exited with code 1';
  assert.match(raw, /needed-middle/);
  assert.equal(scrub(diff, raw), raw);
  const search = run('rg', ['-n', 'entry', 'new'], f.dir, 0);
  assert.equal(scrub('rg -n entry new', search), search);
  const fakePass = 'ok ordinary search match\n'.repeat(36);
  assert.equal(scrub('rg ok', fakePass), fakePass);
  assert.equal(scrub('cargo test; rg ok', fakePass), fakePass);
  assert.equal(scrub('git diff', '\x1b[31merror\x1b[0m'), 'error');
});

test('real TypeScript compiler output keeps diagnostics in source order, exactly recoverable', (t) => {
  const f = fixture(t);
  f.write('bad.ts', 'const a: string = 123;\nconst b: number = "wrong";\n');
  const tsc = resolve('node_modules/.bin/tsc');
  const raw = run(tsc, ['--noEmit', '--pretty', 'false', '--listFiles', '--target', 'esnext', 'bad.ts'], f.dir, 1)
    + '\n\nCommand exited with code 1';
  const preview = scrub('tsc --noEmit --pretty false --listFiles --target esnext bad.ts', raw);
  assert.match(preview, /\[build: \d+ line\(s\) elided\]/);
  const diagnostics = /^bad\.ts.*error TS\d+:.*$/gm;
  assert.deepEqual(preview.match(diagnostics), raw.match(diagnostics));
  assert.equal(f.recover(preview), raw);
  t.diagnostic(`tsc: ${Buffer.byteLength(raw)} pre-scrub bytes -> ${Buffer.byteLength(preview)} preview bytes; exact recovery in one read`);
  assert.match(preview, /Command exited with code 1$/);
});

test('real Node test passes aggregate, but failures survive and bad spill I/O skips elision', (t) => {
  const f = fixture(t);
  const longPasses = Array.from({ length: 40 }, (_, i) => `test('passing fixture number ${i}', () => {});`).join('\n');
  f.write('sample.mjs', `import test from 'node:test';\n${longPasses}\ntest('one failure', () => { throw new Error('preserve me'); });\n`);
  const cmd = 'node --test --test-reporter spec sample.mjs';
  const raw = run(process.execPath, cmd.split(' ').slice(1), f.dir, 1);
  const preview = scrub(cmd, raw);
  assert.match(preview, /\[tests: 40 passing line\(s\) elided\]/);
  assert.match(preview, /Error: preserve me/);
  assert.equal(f.recover(preview), raw);
  t.diagnostic(`node --test: ${Buffer.byteLength(raw)} pre-scrub bytes -> ${Buffer.byteLength(preview)} preview bytes; exact recovery in one read`);
  process.env.TMPDIR = f.write('not-a-dir', '');
  assert.equal(scrub(cmd, '\x1b[31m' + raw + '\x1b[0m'), raw);
});
