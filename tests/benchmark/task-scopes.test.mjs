import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { scopedTask } from '../../benchmark/lib/task-scopes.mjs';

const root = fileURLToPath(new URL('../../benchmark/tasks/', import.meta.url));
test('task scopes use manifests and retain legacy fixture scopes', () => {
  assert.deepEqual(scopedTask(root, 'feature/t3').allowedChanges, ['src/store.js', 'src/report.js']);
  assert.deepEqual(scopedTask(root, 'bugfix/t1').allowedChanges, ['src/paging.js']);
  assert.deepEqual(scopedTask(root, 'refactor/t1').allowedChanges, ['src/prices.js', 'src/tax.js']);
  assert.throws(() => scopedTask(root, 'bugfix/missing'), /unknown task/);
});
