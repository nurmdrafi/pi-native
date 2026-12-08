// Scripted local provider for offline Phase 2 replay plumbing. No HTTP requests.
// PI_REPLAY_SCRIPT=fixed runs plan.fixedCalls on PI_REPLAY_FIXTURE; it ignores
// the prompt and answers "Done". PI_REPLAY_SCRIPT=resume runs the two-prompt
// resume task and, after Anchor Guard blocks the edit, reads the window in
// PI_REPLAY_REMEDY ("<offset>,<limit>") before retrying the edit.
import { createAssistantMessageEventStream } from '@earendil-works/pi-ai';
import type { AssistantMessage, ToolCall, TextContent } from '@earendil-works/pi-ai';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { fixedCalls } from './phase2-replay-plan.mjs';

const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
const edits = [
  { oldText: 'primary_workers=4', newText: 'primary_workers=5' },
  { oldText: 'standby_workers=2', newText: 'standby_workers=3' },
];

export default function smokeProvider(pi: ExtensionAPI) {
  pi.registerProvider('phase2-replay-local', {
    baseUrl: 'http://127.0.0.1:1',
    apiKey: 'local-smoke-only',
    api: 'phase2-replay-local-api',
    models: [{
      id: 'local-smoke', name: 'Local replay smoke', input: ['text'], cost,
      contextWindow: 64_000, maxTokens: 2_000, reasoning: true,
    }],
    streamSimple(model, { messages }) {
      const script = process.env.PI_REPLAY_SCRIPT;
      const path = process.env.PI_REPLAY_FIXTURE as string;
      const last = messages.findLastIndex(({ role }) => role === 'user');
      const turn = messages.slice(last + 1);
      const stage = messages.filter(({ role }) => role === 'user').length;
      const results = turn.filter(({ role }) => role === 'toolResult');
      const tail = results.at(-1);
      const previous = tail?.role === 'toolResult' ? tail : undefined;
      const toolCall = (name: string, args: ToolCall['arguments']): ToolCall => ({
        type: 'toolCall', name, arguments: args, id: `smoke-${stage}-${results.length}`,
      });
      let content: TextContent | ToolCall;
      if (script === 'fixed') {
        content = results.length < fixedCalls.length
          ? toolCall('piread', { path, ...fixedCalls[results.length] })
          : { type: 'text', text: 'Done' };
      } else if (stage === 1) {
        content = previous ? { type: 'text', text: 'RESULT 4' } : toolCall('piread', { path });
      } else if (!previous || (previous.toolName === 'piread' && !previous.isError)) {
        content = toolCall('piedit', { path, edits });
      } else if (results.length === 1 && previous.isError) {
        const [offset, limit] = (process.env.PI_REPLAY_REMEDY ?? '').split(',').map(Number);
        if (!Number.isInteger(offset) || !Number.isInteger(limit)) throw new Error('PI_REPLAY_REMEDY must be "<offset>,<limit>"');
        content = toolCall('piread', { path, offset, limit });
      } else {
        content = { type: 'text', text: 'Done' };
      }
      const stream = createAssistantMessageEventStream();
      const stopReason = content.type === 'text' ? 'stop' : 'toolUse';
      const message: AssistantMessage = {
        role: 'assistant', content: [content], stopReason, provider: model.provider, model: model.id, api: model.api,
        timestamp: Date.now(), usage: { input: 5, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 6, cost },
      };
      stream.push({ type: 'start', partial: { ...message, content: [] } });
      if (content.type === 'toolCall') {
        stream.push({ type: 'toolcall_start', contentIndex: 0, partial: message });
        stream.push({ type: 'toolcall_end', contentIndex: 0, toolCall: content, partial: message });
      } else {
        stream.push({ type: 'text_start', contentIndex: 0, partial: message });
        stream.push({ type: 'text_end', contentIndex: 0, content: content.text, partial: message });
      }
      stream.push({ type: 'done', reason: stopReason, message });
      stream.end();
      return stream;
    },
  });
}
