// Codex Responses projects textual tool blocks joined by LF and supplies a
// placeholder for empty output. Replay fixtures are text-only.
export function projectedText(content) {
  if (!Array.isArray(content) || content.some((block) => block?.type !== 'text' || typeof block.text !== 'string')) {
    throw new Error('Unexpected non-text replay tool result');
  }
  const text = content.map((block) => block.text).join('\n');
  return text.trim() ? text.toWellFormed() : '(no tool output)';
}

export function collectMetrics(entries) {
  if (entries[0]?.type !== 'session') throw new Error('Missing replay session header');
  const usage = { calls: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, totalInput: 0, peak: 0 };
  const results = [];
  const errors = [];
  const models = new Set();
  const calls = new Map();
  const lastRead = new Map();
  let final;
  let prompts = 0;
  for (const [index, entry] of entries.entries()) {
    if (entry.type !== 'message') continue;
    const msg = entry.message;
    if (msg.role === 'user') {
      prompts++;
      final = undefined;
    } else if (msg.role === 'assistant') {
      models.add(`${msg.provider}/${msg.model}`);
      if (['error', 'aborted', 'length'].includes(msg.stopReason)) errors.push(msg.stopReason);
      if (!msg.usage) throw new Error('Missing model usage in replay session');
      usage.calls++;
      for (const key of ['input', 'cacheRead', 'cacheWrite', 'output']) usage[key] += msg.usage[key] ?? 0;
      const input = (msg.usage.input ?? 0) + (msg.usage.cacheRead ?? 0) + (msg.usage.cacheWrite ?? 0);
      usage.totalInput += input;
      usage.peak = Math.max(usage.peak, input);
      for (const part of msg.content) {
        if (part.type === 'toolCall') calls.set(part.id, part.arguments);
      }
      final = msg.stopReason === 'stop' ? msg.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n') : undefined;
    } else if (msg.role === 'toolResult') {
      const args = calls.get(msg.toolCallId);
      if (!args) throw new Error(`No initiating tool call at session line ${index + 1}`);
      const text = projectedText(msg.content);
      const item = { line: index + 1, prompt: prompts, tool: msg.toolName,
        bytes: Buffer.byteLength(text), lines: text.split('\n').length, error: !!msg.isError };
      if (msg.isError) item.reason = text;
      if (msg.toolName === 'piread') {
        const path = String(args.path).split('/').at(-1);
        const previous = lastRead.get(path);
        const offset = args.offset ?? 1;
        item.profile = args.hits ? 'hits' : args.limit != null ? 'window' : 'broad';
        item.broadMetadata = msg.details?.broadRead != null;
        // Use a separate label for reads of a previously read path when the
        // persisted metadata does not establish an intentional continuation.
        item.followUp = !previous ? 'first' : previous.nextOffset === offset && item.profile === 'broad' ? 'continuation' : 'other';
        const nextOffset = msg.details?.broadRead?.nextOffset;
        lastRead.set(path, { nextOffset });
        item.args = args;
      }
      results.push(item);
    }
  }
  return { final, usage, results, errors, prompts, models: [...models] };
}
