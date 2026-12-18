import assert from 'node:assert/strict';
import test from 'node:test';
import register, { likelyEdit } from '../../benchmark/post-edit-verification.ts';

test('experimental reminder only modifies successful likely shell edits', () => {
  for (const command of ['cat > src/a.js <<EOF', "sed -i '' s/a/b/ file", "python3 - <<'PY'\npass\nPY"])
    assert.equal(likelyEdit(command), true);
  for (const command of ['cat src/a.js', 'git status', 'npm test'])
    assert.equal(likelyEdit(command), false);
  let handler;
  register({ on(name, fn) { assert.equal(name, 'tool_result'); handler = fn; } });
  const event = { toolName: 'pibash', input: { command: 'cat > a' },
    content: [{ type: 'text', text: 'done' }], isError: false };
  assert.equal(handler({ ...event, isError: true }), undefined);
  assert.equal(handler({ ...event, input: { ...event.input, action: 'status' } }), undefined);
  assert.equal(handler({ ...event, toolName: 'bash' }), undefined);
  const result = handler(event);
  assert.deepEqual(result.content[0], event.content[0]);
  assert.match(result.content[1].text, /run the relevant tests/);
});
