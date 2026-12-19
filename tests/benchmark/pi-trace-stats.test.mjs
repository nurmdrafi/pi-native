import assert from 'node:assert/strict';
import test from 'node:test';
import { piTraceStats } from '../../benchmark/lib/pi-trace-stats.mjs';

test('summarizes tool waits without retaining command text', () => {
  const events = [
    { type: 'message_end', message: { role: 'assistant' } },
    { type: 'tool_execution_start', toolCallId: 'a', args: { command: 'private', waitMs: 30000 } },
    { type: 'tool_execution_end', toolCallId: 'a', durationMs: 29000, isError: true },
    { type: 'tool_execution_start', toolCallId: 'b', args: { command: 'private' } },
    { type: 'tool_execution_end', toolCallId: 'b', durationMs: 100 },
  ];
  assert.deepEqual(piTraceStats(events, 35000), { elapsedMs: 35000, modelResponses: 1,
    toolMs: 29100, waitedToolMs: 29000, longestToolMs: 29000, toolErrors: 1, residualMs: 5900 });
});
