import assert from 'node:assert/strict';
import test from 'node:test';
import { createAssistantMessageEventStream, getCurrentTools } from '@earendil-works/pi-ai';
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';
import superbash from '../../extensions/superbash/index.ts';

test('native and wrapper shell tools complete a multi-step local model cycle', async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  const observations = new Map();
  let selected = 'bash';
  runtime.registerProvider('shell-cycle', {
    baseUrl: 'http://127.0.0.1:1', apiKey: 'offline-fixture', api: 'shell-cycle-api',
    models: [{ id: 'local', name: 'Local', input: ['text'], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model, context) {
      const seen = observations.get(selected);
      const step = seen.length;
      seen.push({ tools: getCurrentTools(context.messages).map(t => t.name),
        results: context.messages.filter(m => m.role === 'toolResult').map(m => m.content[0]?.text) });
      const content = step < 2 ? [{ type: 'toolCall', id: `call-${step}`, name: selected,
        arguments: { command: step === 0 ? 'printf hello' : 'printf world' } }]
        : [{ type: 'text', text: 'Finished' }];
      const reason = step < 2 ? 'toolUse' : 'stop';
      const message = { role: 'assistant', content, stopReason: reason, provider: model.provider, api: model.api,
        model: model.id, timestamp: Date.now(), usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost } };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: 'start', partial: { ...message, content: [] } });
      stream.push({ type: 'done', reason, message }); stream.end(); return stream;
    },
  });
  try {
    for (const arm of ['bash', 'superbash']) {
      selected = arm;
      observations.set(arm, []);
      const settings = SettingsManager.inMemory(arm === 'superbash' ? { defaultTools: ['-read', '-write', '-edit', '-bash'] } : {});
      const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
        noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
        extensionFactories: arm === 'superbash' ? [superbash] : [] });
      await loader.reload();
      const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
        model: runtime.getModel('shell-cycle', 'local'), settingsManager: settings, resourceLoader: loader,
        sessionManager: SessionManager.inMemory() });
      try {
        await session.bindExtensions({});
        await session.prompt('Run two shell commands');
        const seen = observations.get(arm);
        assert.equal(seen.length, 3);
        assert.ok(seen.every(step => step.tools.includes(arm)));
        assert.deepEqual(seen[2].results, ['hello', 'world']);
      } finally { session.dispose(); }
    }
  } finally { await runtime.settleCredentialWrites(); }
});
