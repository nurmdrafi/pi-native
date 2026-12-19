import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeShellConfig } from '../../benchmark/lib/native-shell.mjs';

test('paired arms use and fingerprint the same current shell binary', t => {
  const root = mkdtempSync(join(tmpdir(), 'native-shell-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const missing = nativeShellConfig(join(root, 'benchmark'), {});
  assert.equal(missing.sha256, null);
  const binary = join(root, 'superbash');
  writeFileSync(binary, 'fixture binary');
  const config = nativeShellConfig(root, { SUPERBASH_BIN: binary, PI_BASH_BIN: '/old/pibash' });
  assert.equal(config.sha256, createHash('sha256').update('fixture binary').digest('hex'));
  assert.deepEqual(config.env, { SUPERBASH_BIN: binary, PI_BASH_BIN: binary, BENCH_PIBASH: binary });
});
