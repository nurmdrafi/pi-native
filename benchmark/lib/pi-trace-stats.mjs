// Summarize timing without retaining command text or model responses.
export function piTraceStats(events, elapsedMs) {
  const starts = new Map();
  let toolMs = 0, waitedToolMs = 0, longestToolMs = 0, toolErrors = 0, modelResponses = 0;
  for (const event of events) {
    if (event.type === 'message_end' && event.message?.role === 'assistant') modelResponses++;
    if (event.type === 'tool_execution_start') starts.set(event.toolCallId, event.args);
    if (event.type !== 'tool_execution_end') continue;
    const args = starts.get(event.toolCallId);
    const duration = Number.isFinite(event.durationMs) && event.durationMs >= 0 ? event.durationMs : 0;
    toolMs += duration;
    longestToolMs = Math.max(longestToolMs, duration);
    if (typeof args?.waitMs === 'number' && args.waitMs > 0) waitedToolMs += duration;
    if (event.isError) toolErrors++;
  }
  return { elapsedMs, modelResponses, toolMs, waitedToolMs, longestToolMs, toolErrors,
    // Includes model latency, startup and other overhead. Concurrent tools can overlap.
    residualMs: Math.max(0, elapsedMs - toolMs) };
}
