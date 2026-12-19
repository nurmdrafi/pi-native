import test from 'node:test';
import assert from 'node:assert/strict';
import { codexMetrics, codexToolEvents, codexShellCommand } from '../../benchmark/lib/codex-events.mjs';
import { shellScopeEvidence } from '../../benchmark/lib/shell-scope-evidence.mjs';

test('Codex usage bounds unknown cache writes and exposes shell scope', () => {
  const events = [
    { type: 'item.started', item: { type: 'command_execution', command: 'echo x > /tmp/out' } },
    { type: 'item.completed', item: { type: 'command_execution', command: 'echo x > /tmp/out' } },
    { type: 'turn.completed', usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 100 } },
  ];
  const m = codexMetrics(events);
  assert.equal(m.completed, true);
  assert.equal(m.toolCalls, 1);
  assert.equal(m.inputTokens, 1000);
  assert.ok(m.costRangeUsd[1] > m.costRangeUsd[0]);
  assert.equal(m.estimatedUsd, m.costRangeUsd[1]);
  assert.equal(shellScopeEvidence(codexToolEvents(events), '/workspace/task').pass, false);
});

test('Codex missing usage and failed turns remain unknown', () => {
  assert.equal(codexMetrics([{ type: 'turn.completed', usage: {} }]).estimatedUsd, null);
  assert.equal(codexMetrics([{ type: 'turn.failed' }]).completed, false);
});

test('unwraps login-shell commands for scope and test evidence', () => {
  assert.equal(codexShellCommand("/bin/zsh -lc 'npm test; echo ok > /tmp/out'"), 'npm test; echo ok > /tmp/out');
  assert.equal(codexShellCommand('npm test'), 'npm test');
  const events = codexToolEvents([{ type: 'item.started', item: { type: 'command_execution',
    command: "/bin/zsh -lc 'echo x > /tmp/out'" } }]);
  assert.equal(shellScopeEvidence(events, '/workspace/task').pass, false);
});
