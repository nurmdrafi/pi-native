// Standard GPT-6 Luna API prices per million tokens, short context.
// Cache writes use the default 30-minute rate. Output includes reasoning.
import { providerAccounting } from './run-stats.mjs';
export const LUNA_RATES = Object.freeze({ input: 0.10, read: 0.01, write: 0.125, output: 0.50 });
const count = n => Number.isSafeInteger(n) && n >= 0;

export function priceLuna({ input, read, write, output }) {
  if (![input, read, write, output].every(count) || read + write > input || input > 272000) return null;
  return ((input - read - write) * LUNA_RATES.input + read * LUNA_RATES.read +
    write * LUNA_RATES.write + output * LUNA_RATES.output) / 1e6;
}

export function lunaUsage(arm, events) {
  if (!arm.startsWith('pi-')) {
    const u = events.findLast(e => e.type === 'result')?.usage;
    if (!u) return null;
    const row = { input: u.input_tokens, read: u.cached_tokens, write: u.cache_write_tokens, output: u.output_tokens };
    // Aggregate usage cannot identify individual long-context requests.
    if (priceLuna(row) === null) return null;
    return { ...row, usd: priceLuna(row) };
  }
  const messages = events.filter(e => e.type === 'message_end' && e.message?.role === 'assistant');
  if (!messages.length) return null;
  const total = { input: 0, read: 0, write: 0, output: 0, usd: 0 };
  for (const { message } of messages) {
    const u = message.usage;
    if (!u || ![u.input, u.cacheRead, u.cacheWrite, u.output].every(count)) return null;
    const row = { input: u.input + u.cacheRead + u.cacheWrite, read: u.cacheRead, write: u.cacheWrite, output: u.output };
    const usd = priceLuna(row);
    if (usd === null) return null;
    for (const key of Object.keys(row)) total[key] += row[key];
    total.usd += usd;
  }
  return total;
}

// Keep a common price basis for all arms while retaining the harness estimate.
export function benchmarkLunaAccounting(arm, events) {
  const accounting = providerAccounting(arm.startsWith('pi-'), events);
  const usage = lunaUsage(arm, events);
  return { ...accounting, harnessReportedUsd: accounting.estimatedUsd,
    estimatedUsd: usage?.usd ?? null, lunaUsage: usage };
}
