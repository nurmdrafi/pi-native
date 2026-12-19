import assert from 'node:assert/strict';
import test from 'node:test';
import { testInvocations } from '../../benchmark/lib/run-stats.mjs';

test('counts explicit test runs and excludes status checks', () => {
  const start = (command, action) => ({ type: 'tool_execution_start', toolName: 'pibash', args: { command, action } });
  assert.equal(testInvocations([
    start('node --test src/a.test.js'),
    start('git diff && npm test'),
    start('pytest tests'),
    start('cat src/a.test.js'),
    start('npm test', 'status'),
    start("python3 - <<'PY'\nprint('edit')\nPY\nnode --test"),
    { type: 'tool_start', name: 'bash', args: { command: 'npm test' } },
    { type: 'tool_start', name: 'read', args: { command: 'npm test' } },
    { type: 'tool_execution_end', args: { command: 'npm test' } },
  ]), 5);
});

test('counts current superbash test runs and excludes job polls', () => {
  const start = action => ({ type: 'tool_execution_start', toolName: 'superbash', args: { command: 'npm test', action } });
  assert.equal(testInvocations([start('run'), start('status'), start('cancel')]), 1);
});
