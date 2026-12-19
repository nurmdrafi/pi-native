// Exercise installed wrapper resources through Pi without a remote provider.
import assert from 'node:assert/strict';
import { createAssistantMessageEventStream, getCurrentTools } from '@earendil-works/pi-ai';
import { createAgentSession, DefaultResourceLoader, estimateTokens, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';
import superbash, { __resetDaemonForTest } from '../extensions/superbash/index.ts';

const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
const seen = [];
function textContent(message) {
  return typeof message?.content === 'string' ? message.content
    : (message?.content ?? []).filter(part => part.type === 'text').map(part => part.text).join('\n');
}
runtime.registerProvider('resource-fixture', {
  baseUrl: 'http://127.0.0.1:1', apiKey: 'offline-fixture', api: 'resource-fixture-api',
  models: [{ id: 'local', name: 'Local', input: ['text'], cost, contextWindow: 64000, maxTokens: 100, reasoning: false }],
  streamSimple(model, context) {
    const last = context.messages.at(-1);
    const tool = last?.role !== 'toolResult';
    seen.push({ tools: getCurrentTools(context.messages).map(t => t.name), last });
    const content = tool ? [{ type: 'toolCall', id: 'resource-shell', name: 'superbash', arguments: { command: 'printf resource-ok' } }]
      : [{ type: 'text', text: 'Done' }];
    const reason = tool ? 'toolUse' : 'stop';
    const message = { role: 'assistant', content, stopReason: reason, provider: model.provider, api: model.api,
      model: model.id, timestamp: Date.now(), usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost } };
    const stream = createAssistantMessageEventStream();
    stream.push({ type: 'start', partial: { ...message, content: [] } });
    stream.push({ type: 'done', reason, message }); stream.end(); return stream;
  },
});
const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
  noExtensions: true, noThemes: true, noContextFiles: true, extensionFactories: [superbash] });
let session;
try {
  await loader.reload();
  assert.ok(loader.getPrompts().prompts.some(p => p.name === 'critical-thinking'));
  assert.ok(loader.getSkills().skills.some(s => s.name === 'systematic-debugging'));
  ({ session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
    model: runtime.getModel('resource-fixture', 'local'), settingsManager: settings, resourceLoader: loader,
    sessionManager: SessionManager.inMemory() }));
  await session.bindExtensions({});
  for (const [command, marker] of [
    ['/critical-thinking fixture question', '# Diagnose before changing'],
    ['/skill:systematic-debugging fixture question', 'Root cause before any fix'],
  ]) {
    const index = seen.length;
    await session.prompt(command);
    const [first, second] = seen.slice(index);
    assert.ok(first.tools.includes('superbash'));
    assert.ok(JSON.stringify(first.last).includes(marker), 'resource body expanded');
    assert.ok(JSON.stringify(first.last).includes('fixture question'), 'arguments preserved');
    assert.equal(second.last.isError, false);
    assert.match(JSON.stringify(second.last.content), /resource-ok/);
    console.log(JSON.stringify({ command: command.split(' ')[0], expanded: true, shellResult: true,
      expandedBytes: Buffer.byteLength(textContent(first.last)), piEstimatedTokens: estimateTokens(first.last),
      shellResultBytes: Buffer.byteLength(textContent(second.last)) }));
  }
} finally { session?.dispose(); __resetDaemonForTest(); await runtime.settleCredentialWrites(); }
