// Scripted local provider for offline bench runs (startup-prefix.mjs and the
// pidx activation acceptance test): one short text answer, no tool calls, no
// HTTP. Mirrors the registration shape of phase1-replay-smoke.ts.
import { writeFileSync } from 'node:fs';
import { createAssistantMessageEventStream } from '@earendil-works/pi-ai';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
export const provider = 'bench-local';
export const model = 'bench-local';

export default function doneProvider(pi: ExtensionAPI) {
  pi.registerProvider(provider, {
    baseUrl: 'http://127.0.0.1:1',
    apiKey: 'local-bench-only',
    api: 'bench-local-api',
    models: [{
      id: model, name: 'Bench local', input: ['text'], cost,
      contextWindow: 32_000, maxTokens: 100, reasoning: false,
    }],
    streamSimple(m) {
      const marker = process.env.PI_BENCH_FIRST_REQUEST;
      if (marker) writeFileSync(marker, JSON.stringify({ epochMs: performance.timeOrigin + performance.now(),
        cpu: process.cpuUsage(), active: pi.getActiveTools(),
        pidx: pi.getCommands().some(command => command.name === "pidx"),
        gate: pi.getCommands().some(command => command.name === "permissions") }), { flag:'wx', mode:0o600 });
      const stream = createAssistantMessageEventStream();
      const message: AssistantMessage = {
        role: 'assistant', content: [{ type: 'text', text: 'Done' }], stopReason: 'stop',
        provider: m.provider, model: m.id, api: m.api,
        timestamp: Date.now(), usage: { input: 0, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 1, cost },
      };
      stream.push({ type: 'start', partial: { ...message, content: [] } });
      stream.push({ type: 'text_start', contentIndex: 0, partial: message });
      stream.push({ type: 'text_end', contentIndex: 0, content: 'Done', partial: message });
      stream.push({ type: 'done', reason: 'stop', message });
      stream.end();
      return stream;
    },
  });
}
