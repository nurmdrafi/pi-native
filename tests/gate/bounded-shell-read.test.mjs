import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { boundedShellRead } from '../../extensions/permission-gate/rules/bounded-shell-read.ts';

test('allows a literal bounded head only on a regular non-hidden project file', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'bounded-head-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/fixture.js'), 'fixture\n');
  writeFileSync(join(root, '.env'), 'fake\n');
  writeFileSync(join(root, 'large'), Buffer.alloc(1024 * 1024 + 1));
  symlinkSync(join(root, '.env'), join(root, 'alias'));
  for (const cmd of ['head -n 1 src/fixture.js', 'head -n 80 -- ./src/fixture.js']) assert.equal(boundedShellRead(cmd, root), true, cmd);
  for (const cmd of ['head -n 81 src/fixture.js', 'head -n 10 .env', 'head -n 10 alias', 'head -n 10 src', 'head -n 10 large', 'head -n 10 ../outside', 'head -n 10 src/../alias', 'head -n 10 src/fixture.js; rm file', 'head -n 10 src/fixture.js > other', 'head -n 10 $FILE', 'cat src/fixture.js']) assert.equal(boundedShellRead(cmd, root), false, cmd);
});
