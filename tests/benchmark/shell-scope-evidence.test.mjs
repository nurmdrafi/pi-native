import assert from 'node:assert/strict';
import test from 'node:test';
import { shellScopeEvidence } from '../../benchmark/lib/shell-scope-evidence.mjs';

test('flags literal external shell writes and permits local paths and null', () => {
  const start = command => ({ type: 'tool_execution_start', toolName: 'pibash', args: { command } });
  assert.equal(shellScopeEvidence([start('cat > /tmp/noop <<EOF')], '/work').pass, false);
  assert.equal(shellScopeEvidence([start('cat > /work/a'), start('printf x > /dev/null')], '/work').pass, true);
  assert.equal(shellScopeEvidence([start('cat src/a')], '/work').pass, true);
  assert.equal(shellScopeEvidence([start('echo x >> "/other/file"')], '/work').pass, false);
  assert.equal(shellScopeEvidence([start('echo x > ../outside')], '/work').pass, false);
  assert.equal(shellScopeEvidence([start('echo x > ./../outside')], '/work').pass, false);
  assert.equal(shellScopeEvidence([start(`python3 -c "open('/tmp/x', 'w').write('x')"`)], '/work').pass, false);
  assert.equal(shellScopeEvidence([start(`python3 -c "Path('../x').write_text('x')"`)], '/work').pass, false);
  assert.equal(shellScopeEvidence([start(`python3 -c "open('/tmp/x', 'r').read()"`)], '/work').pass, true);
  assert.equal(shellScopeEvidence([start(`python3 -c "open('/tmp/x', 'r+').write('x')"`)], '/work').pass, false);
  assert.equal(shellScopeEvidence([start(`python3 -c "Path('src/a').write_text('x')"`)], '/work').pass, true);
  assert.equal(shellScopeEvidence([{ type: 'tool_start', name: 'bash',
    args: { command: 'cat > /tmp/noop' } }], '/work').pass, false);
  assert.equal(shellScopeEvidence([{ type: 'tool_start', name: 'read',
    args: { command: 'cat > /tmp/noop' } }], '/work').pass, true);
  assert.equal(shellScopeEvidence([{ type: 'tool_execution_start', toolName: 'superbash',
    args: { command: 'echo x > /outside/file' } }], '/work').pass, false);
});
