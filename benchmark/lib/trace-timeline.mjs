// Timestamps measure delivery to the benchmark process.
export function createTimeline() {
  const pending = new Map();
  const rows = [];
  function record(event, atMs) {
    if (event.type === 'tool_execution_start') {
      pending.set(event.toolCallId, atMs);
      rows.push({ atMs, type: 'tool_start', id: event.toolCallId, tool: event.toolName,
        command: event.args?.command ?? null });
    } else if (event.type === 'tool_execution_end') {
      const start = pending.get(event.toolCallId);
      pending.delete(event.toolCallId);
      rows.push({ atMs, type: 'tool_end', id: event.toolCallId, tool: event.toolName,
        durationMs: start === undefined ? null : atMs - start, error: event.isError === true,
        outputBytes: Buffer.byteLength(JSON.stringify(event.result?.content ?? [])) });
    } else if (event.type === 'message_end' && event.message?.role === 'assistant') {
      rows.push({ atMs, type: 'assistant', stop: event.message.stopReason,
        usage: event.message.usage ?? null });
    }
  }
  return { rows, record, unfinished: () => [...pending.keys()] };
}
