import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';

function fixture(t, os, arch, verify = false) {
  const root = mkdtempSync(join(tmpdir(), 'pi-gitleaks-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['mock', 'scripts/lib', 'payload']) mkdirSync(join(root, dir), { recursive: true });
  const script = join(root, 'scripts/lib/install-gitleaks.sh');
  copyFileSync(new URL('../../scripts/lib/install-gitleaks.sh', import.meta.url), script);
  const mock = (name, body) => writeFileSync(join(root, 'mock', name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const archive = join(root, 'fixture.tar.gz');
  writeFileSync(join(root, 'payload/gitleaks'), '#!/bin/sh\n[ "$1" = version ] && echo 8.30.1\n', { mode: 0o755 });
  const tar = spawnSync('tar', ['-czf', archive, '-C', join(root, 'payload'), 'gitleaks']);
  assert.equal(tar.status, 0, String(tar.stderr));
  mock('uname', `case "$1" in -s) echo ${os};; -m) echo ${arch};; esac`);
  mock('curl', `while [ "$#" -gt 0 ]; do
    case "$1" in
      -o) cp "$FIXTURE_ARCHIVE" "$2"; shift;;
      https://*) printf '%s\\n' "$1" > "$TRACE";;
    esac
    shift
  done`);
  mock('node', verify ? 'exec "$REAL_NODE" "$@"' : '[ -f "$3" ] && [ "${#4}" -eq 64 ]');
  const trace = join(root, 'trace');
  const bin = join(root, 'bin/gitleaks');
  return { bin, trace, run: () => spawnSync('sh', [script], { encoding: 'utf8', env: {
    PATH: `${join(root, 'mock')}:${process.env.PATH}`, REAL_NODE: process.execPath, FIXTURE_ARCHIVE: archive, TRACE: trace,
  } }) };
}

for (const [os, arch, asset] of [
  ['Darwin', 'x86_64', 'darwin_x64'], ['Darwin', 'arm64', 'darwin_arm64'],
  ['Linux', 'x86_64', 'linux_x64'], ['Linux', 'aarch64', 'linux_arm64'],
]) test(`installs the verified archive layout for ${os} ${arch}`, (t) => {
  const f = fixture(t, os, arch);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(f.trace, 'utf8').trim(), `https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_${asset}.tar.gz`);
  assert.equal(spawnSync(f.bin, ['version'], { encoding: 'utf8' }).stdout.trim(), '8.30.1');
});

test('a checksum mismatch never replaces the existing executable', (t) => {
  const f = fixture(t, 'Linux', 'x86_64', true);
  const binDir = join(f.bin, '..');
  mkdirSync(binDir);
  writeFileSync(f.bin, 'old executable', { mode: 0o755 });
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /checksum mismatch/);
  assert.equal(readFileSync(f.bin, 'utf8'), 'old executable');
  assert.deepEqual(readdirSync(binDir), ['gitleaks']);
});

test('unsupported architecture does not fetch an archive', (t) => {
  const f = fixture(t, 'Linux', 'riscv64');
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no bundled Gitleaks download/);
  assert.equal(existsSync(f.trace), false);
});
