import { LUNA_RATES, priceLuna } from './luna-accounting.mjs';
import { tokenCount } from './run-stats.mjs';

// Convert Codex JSONL command events to the shared shell-scope evidence shape.
export function codexShellCommand(command) {
  if (typeof command !== 'string') return command;
  const wrapped = /^\/(?:bin|usr\/bin)\/(?:zsh|bash|sh) -lc '(.*)'$/s.exec(command);
  return wrapped ? wrapped[1].split("'\\''").join("'") : command;
}

export function codexToolEvents(events) {
  return events.filter(e => e.type === 'item.started' && e.item?.type === 'command_execution')
    .map(e => ({ type: 'tool_execution_start', toolName: 'bash', args: { command: codexShellCommand(e.item.command) } }));
}

export function codexMetrics(events) {
  const turns = events.filter(e => e.type === 'turn.completed');
  const sum = key => {
    const values = turns.map(e => tokenCount(e.usage?.[key]));
    return values.length && values.every(v => v !== null) ? tokenCount(values.reduce((a, b) => a + b, 0)) : null;
  };
  const inputTokens = sum('input_tokens'), cachedInput = sum('cached_input_tokens'), outputTokens = sum('output_tokens');
  const completed = turns.length > 0 && events.at(-1)?.type === 'turn.completed' &&
    !events.some(e => e.type === 'turn.failed' || e.type === 'error');
  // Codex reports cached input but may omit cache-write tokens. Bound the
  // estimate using ordinary input and cache-write rates for uncached tokens.
  const lower = priceLuna({ input: inputTokens, read: cachedInput, write: 0, output: outputTokens });
  const upper = lower === null ? null : lower + (inputTokens - cachedInput) * (LUNA_RATES.write - LUNA_RATES.input) / 1e6;
  const tools = codexToolEvents(events);
  return { completed, inputTokens, outputTokens, cachedInput, toolCalls: tools.length,
    estimatedUsd: upper, costRangeUsd: lower === null ? null : [lower, upper],
    harnessReportedUsd: null, lunaUsage: null };
}
