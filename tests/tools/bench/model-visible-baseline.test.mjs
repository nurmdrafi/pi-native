import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';

const benchmark = fileURLToPath(new URL('./model-visible-baseline.mjs', import.meta.url));

test('model-visible rows do not depend on the temporary root length', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'model-visible-portable-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  function measure(name) {
    const temp = join(root, name);
    mkdirSync(temp);
    const output = join(temp, 'result.json');
    execFileSync(process.execPath, [benchmark, '--json', output], {
      env: { ...process.env, TMPDIR: temp },
      timeout: 30_000,
    });
    return JSON.parse(readFileSync(output, 'utf8')).rows;
  }

  const short = measure('a');
  const long = measure('a-longer-temporary-directory-name');
  assert.deepEqual(long.map((row) => row.name), short.map((row) => row.name));
  assert.deepEqual(long.flatMap((row, i) => isDeepStrictEqual(row, short[i]) ? [] : [{ short: short[i], long: row }]), []);
});
