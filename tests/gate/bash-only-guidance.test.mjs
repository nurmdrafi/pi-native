import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freshGate } from './harness/stub.mjs';

test('read guidance is limited to pibash-only sessions with the gate loaded', async () => {
  const gate = freshGate();
  const start = async (selectedTools, extra = {}) => {
    const systemPromptOptions = { selectedTools, toolGuidelines: {}, ...extra };
    assert.equal(await gate.invoke('before_agent_start', { systemPromptOptions }), undefined);
    return systemPromptOptions.toolGuidelines.pibash ?? [];
  };
  assert.match((await start(['pibash']))[0], /one file per call with head -n 80 path/);
  assert.deepEqual(await start(['pibash', 'piread']), []);
  assert.deepEqual(await start(['pibash', 'read']), []);
  assert.deepEqual(await start(['bash']), []);
  assert.deepEqual(await start(['pibash'], { customPrompt: 'custom' }), []);
});

test('blocked Bash-only reads explain the standalone command shape', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'gate-head-hint-'));
  const file = join(cwd, 'fixture.js');
  writeFileSync(file, 'export const value = 1;\n');
  try {
    const gate = freshGate();
    gate.getActiveTools = () => ['pibash'];
    const call = command => gate.invoke('tool_call', {
      type: 'tool_call', toolName: 'pibash', toolCallId: 'test', input: { command },
    }, { cwd, hasUI: false });
    const blocked = await call('head -n 80 fixture.js && pwd');
    assert.match(blocked?.reason ?? '', /standalone head -n 80 path/);
    assert.match(blocked.reason, /No chains, pipes or redirection/);
    assert.equal(await call('head -n 80 fixture.js'), undefined);
  } finally {
    unlinkSync(file);
    rmdirSync(cwd);
  }
});
