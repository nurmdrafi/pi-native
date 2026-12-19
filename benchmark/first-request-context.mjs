// Capture the configured wrapper's first provider request without network access.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAssistantMessageEventStream, getCurrentTools } from '@earendil-works/pi-ai';
import { createAgentSession, DefaultResourceLoader, estimateTokens, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(readFileSync(new URL('../settings.json', import.meta.url), 'utf8'));
// The configured external package has skills disabled. Do not fetch packages in an offline audit.
const settings = SettingsManager.inMemory({ extensions: config.extensions, defaultTools: config.defaultTools, packages: [] });
const credentials = { async read() {}, async modify(_path, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
const agents = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8').trim();
const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
let request;
const requests = [];
runtime.registerProvider('context-fixture', {
  baseUrl: 'http://127.0.0.1:1', apiKey: 'offline-fixture', api: 'context-fixture-api',
  models: [{ id: 'local', name: 'Local', input: ['text'], cost, contextWindow: 64000, maxTokens: 100, reasoning: false }],
  streamSimple(model, context) {
    const systemMessages = context.messages.filter(message => message.role === 'system');
    const system = systemMessages.map(message => [
      typeof message.content === 'string' ? message.content : JSON.stringify(message.content),
      ...Object.values(message.sections ?? {}).filter(value => typeof value === 'string'),
    ].join('\n')).join('\n');
    const tools = getCurrentTools(context.messages).map(({ name, description, parameters }) => ({ name, description, parameters }));
    const lines = system.split('\n').map(line => line.trim()).filter(Boolean);
    const counts = new Map();
    for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
    request = { systemBytes: Buffer.byteLength(system), toolBytes: Buffer.byteLength(JSON.stringify(tools)),
      systemParts: systemMessages.map(message => ({
        contentBytes: Buffer.byteLength(typeof message.content === 'string' ? message.content : JSON.stringify(message.content)),
        sections: Object.fromEntries(Object.entries(message.sections ?? {}).map(([key, value]) => [key, typeof value === 'string' ? Buffer.byteLength(value) : 0])),
      })),
      agentsOccurrences: system.split(agents).length - 1,
      messageBytes: Buffer.byteLength(JSON.stringify(context.messages)), tools: tools.map(t => t.name),
      estimatedTokens: estimateTokens({ role: 'system', content: system, toolsAdded: tools, timestamp: 0 }),
      duplicateLines: [...counts].filter(([, n]) => n > 1).map(([line, count]) => ({ bytes: Buffer.byteLength(line), count })) };
    requests.push({ system, systemMessages });
    const message = { role: 'assistant', content: [{ type: 'text', text: 'OK' }], stopReason: 'stop',
      provider: model.provider, api: model.api, model: model.id, timestamp: Date.now(),
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost } };
    const stream = createAssistantMessageEventStream();
    stream.push({ type: 'start', partial: { ...message, content: [] } });
    stream.push({ type: 'done', reason: 'stop', message }); stream.end(); return stream;
  },
});
const loader = new DefaultResourceLoader({ cwd: root, agentDir: root, settingsManager: settings,
  disabledBuiltinExtensions: ['mcp', 'llama.cpp', 'codemode'] });
let session;
try {
  await loader.reload();
  if (loader.getExtensions().errors.length) throw new Error('Extension loading failed');
  ({ session } = await createAgentSession({ cwd: root, agentDir: root, modelRuntime: runtime,
    model: runtime.getModel('context-fixture', 'local'), settingsManager: settings,
    resourceLoader: loader, sessionManager: SessionManager.inMemory() }));
  await session.bindExtensions({});
  await session.prompt('Reply OK.');
  if (!request) throw new Error('No provider request captured');
  const first = request;
  assert.equal(first.agentsOccurrences, 1, 'project guidance must remain present exactly once');
  assert.deepEqual(first.tools, ['superbash'], 'optional tool schemas must not enter a plain startup request');
  assert.ok(first.systemParts.every(part => !part.sections.skills),
    'manual skills must not be advertised in the default system prompt');
  await session.prompt('Inspect the Pi SDK documentation.');
  assert.ok(requests.at(-1).system.includes('For Pi, SDK or resource questions'),
    'documentation paths must be available on request');
  console.log(JSON.stringify({ conditions: 'Configured local extensions, skills, prompts and AGENTS; external packages and built-in MCP/llama/codemode disabled; offline provider', ...first }, null, 2));
} finally { session?.dispose(); await runtime.settleCredentialWrites(); }
