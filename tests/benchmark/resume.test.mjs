import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { resumeRows } from '../../benchmark/lib/resume.mjs';

test('resumption preserves timeouts and rejects duplicate or mismatched results', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bench-resume-')), path = join(dir, 'rows.jsonl');
  const row = { event: 'result', batchId: 'batch', task: 'bugfix/t1', arm: 'codex',
    trial: 1, completed: false, error: 'ETIMEDOUT', pass: false };
  const write = rows => writeFileSync(path, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  const read = () => resumeRows(path, ['bugfix/t1'], ['codex'], 2);
  try {
    write([row]);
    assert.deepEqual(read(), [row]);
    write([row, row]);
    assert.throws(read, /Invalid resume/);
    write([{ ...row, arm: 'freehand' }]);
    assert.throws(read, /Invalid resume/);
    write([{ ...row, error: 'ENOENT' }]);
    assert.throws(read, /Invalid resume/);
  } finally {
    unlinkSync(path);
    rmdirSync(dir);
  }
});
