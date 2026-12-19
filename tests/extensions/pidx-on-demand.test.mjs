import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAssistantMessageEventStream, getCurrentTools } from '@earendil-works/pi-ai';
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';
import pidx from '../../extensions/pidx/index.ts';
import { automaticToolMode } from '../../extensions/shared/requested-tools.ts';

test('session requests reveal pidx to the model on demand and respect explicit off', async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const modelRuntime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const seen = [];
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  modelRuntime.registerProvider('pidx-fixture', {
    baseUrl: 'http://127.0.0.1:1', apiKey: 'offline-fixture', api: 'pidx-fixture-api',
    models: [{ id: 'local', name: 'Local', input: ['text'], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model, context) {
      seen.push(getCurrentTools(context.messages).map(tool => tool.name));
      const message = { role: 'assistant', content: [{ type: 'text', text: 'Done' }], stopReason: 'stop',
        provider: model.provider, api: model.api, model: model.id, timestamp: Date.now(),
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost } };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: 'start', partial: { ...message, content: [] } });
      stream.push({ type: 'done', reason: 'stop', message });
      stream.end();
      return stream;
    },
  });
  const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true, extensionFactories: [pidx] });
  await loader.reload();
  const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime,
    model: modelRuntime.getModel('pidx-fixture', 'local'), settingsManager: settings, resourceLoader: loader,
    sessionManager: SessionManager.inMemory() });
  try {
    await session.bindExtensions({});
    await session.prompt('Fix the pidx parser');
    assert.ok(!session.getAllTools().some(tool => tool.name === 'pidx'));
    await session.prompt('Review the previous session');
    assert.ok(!session.getActiveToolNames().includes('pidx'), 'automatic activation ends with the run');
    await session.prompt('Fix the parser');
    await session.prompt('/pidx off');
    await session.prompt('Review session cost');
    await session.prompt('/pidx on');
    await session.prompt('Review session usage');
    assert.deepEqual(seen.map(tools => tools.includes('pidx')), [false, true, false, false, true], JSON.stringify(seen));
    const restrictedLoader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
      noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true, extensionFactories: [pidx] });
    await restrictedLoader.reload();
    const restrictedManager = SessionManager.inMemory();
    const { session: restricted } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime,
      model: modelRuntime.getModel('pidx-fixture', 'local'), settingsManager: settings, resourceLoader: restrictedLoader,
      sessionManager: restrictedManager, tools: [] });
    try {
      await restricted.bindExtensions({});
      await restricted.prompt('Review the previous session');
      assert.ok(!seen.at(-1).includes('pidx'));
      assert.equal(automaticToolMode({ sessionManager: restrictedManager }, 'pidx'), undefined);
    } finally { restricted.dispose(); }
  } finally { session.dispose(); await modelRuntime.settleCredentialWrites(); }
});

test('restoring a branch preserves explicit pidx mode and clears interrupted automatic use', async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const modelRuntime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  try {
    for (const mode of ['auto', 'idle', 'on', 'off']) {
      const manager = SessionManager.inMemory();
      manager.appendMessage({ role: 'system', content: '', timestamp: 1,
        toolsAdded: [{ name: 'pidx', description: 'pidx', parameters: { type: 'object', properties: {} } }] });
      manager.appendCustomEntry('freehand-tool-mode:pidx', { mode });
      const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
      const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
        noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true, extensionFactories: [pidx] });
      await loader.reload();
      const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime,
        settingsManager: settings, resourceLoader: loader, sessionManager: manager });
      try {
        await session.bindExtensions({});
        assert.equal(session.getActiveToolNames().includes('pidx'), mode === 'on', mode);
        assert.equal(automaticToolMode({ sessionManager: manager }, 'pidx'), mode === 'auto' ? 'idle' : mode);
      } finally { session.dispose(); }
    }
  } finally { await modelRuntime.settleCredentialWrites(); }
});

test('a local model can call the automatically exposed pidx tool', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pidx-cycle-')), binary = join(dir, 'pidx');
  const previous = process.env.PI_PIDX_BIN;
  writeFileSync(binary, `#!${process.execPath}\nprocess.stdout.write('{"session":"fixture"}\\n');\nprocess.stderr.write('{"sessions":1,"parsed":1,"reused":0}\\n');\n`, { mode: 0o700 });
  process.env.PI_PIDX_BIN = binary;
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const seen = [];
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  runtime.registerProvider('pidx-cycle', {
    baseUrl: 'http://127.0.0.1:1', apiKey: 'offline-fixture', api: 'pidx-cycle-api',
    models: [{ id: 'local', name: 'Local', input: ['text'], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model, context) {
      seen.push(context.messages);
      const call = seen.length === 1;
      const content = call ? [{ type: 'toolCall', id: 'pidx-call', name: 'pidx', arguments: { stdout: true } }]
        : [{ type: 'text', text: 'Done' }];
      const reason = call ? 'toolUse' : 'stop';
      const message = { role: 'assistant', content, stopReason: reason, provider: model.provider, api: model.api,
        model: model.id, timestamp: Date.now(), usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost } };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: 'start', partial: { ...message, content: [] } });
      stream.push({ type: 'done', reason, message }); stream.end(); return stream;
    },
  });
  const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true, extensionFactories: [pidx] });
  let session;
  try {
    await loader.reload();
    ({ session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
      model: runtime.getModel('pidx-cycle', 'local'), settingsManager: settings, resourceLoader: loader, sessionManager: SessionManager.inMemory() }));
    await session.bindExtensions({});
    await session.prompt('Review the previous session');
    assert.equal(seen.length, 2);
    assert.ok(getCurrentTools(seen[0]).some(tool => tool.name === 'pidx'));
    const result = seen[1].find(message => message.role === 'toolResult' && message.toolName === 'pidx');
    assert.match(result?.content[0]?.text ?? '', /"session":"fixture"/);
    assert.equal(result?.isError, false);
    assert.ok(!session.getActiveToolNames().includes('pidx'));
  } finally {
    session?.dispose(); await runtime.settleCredentialWrites();
    if (previous === undefined) delete process.env.PI_PIDX_BIN; else process.env.PI_PIDX_BIN = previous;
    unlinkSync(binary); rmdirSync(dir);
  }
});
