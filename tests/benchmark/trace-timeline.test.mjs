import assert from 'node:assert/strict';
import test from 'node:test';
import { createTimeline } from '../../benchmark/lib/trace-timeline.mjs';

test('pairs tool timings and retains unfinished calls', () => {
  const trace = createTimeline();
  trace.record({ type: 'tool_execution_start', toolCallId: 'a', toolName: 'pibash',
    args: { command: 'pwd' } }, 10);
  trace.record({ type: 'tool_execution_start', toolCallId: 'b', toolName: 'pibash' }, 12);
  trace.record({ type: 'tool_execution_end', toolCallId: 'a', toolName: 'pibash',
    result: { content: [{ type: 'text', text: '/work' }] } }, 25);
  assert.equal(trace.rows[2].durationMs, 15);
  assert.deepEqual(trace.unfinished(), ['b']);
});
