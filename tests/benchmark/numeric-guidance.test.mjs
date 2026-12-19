import assert from 'node:assert/strict';
import test from 'node:test';
import numericGuidance, { numericParsingRequest } from '../../benchmark/numeric-precision-guidance.ts';
import exactGuidance from '../../benchmark/exact-decimal-guidance.ts';
import superbash from '../../extensions/superbash/index.ts';
import { decimalParsingRequest } from '../../extensions/superbash/decimal-cue.ts';
import { createAssistantMessageEventStream } from '@earendil-works/pi-ai';
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';

test('numeric guidance applies only to numeric parsing requests', () => {
  assert.equal(numericParsingRequest('Implement parseSize in src/size.js.'), true);
  assert.equal(numericParsingRequest('Fix parseAmount in src/amount.js.'), true);
  assert.equal(numericParsingRequest('Fix numeric parsing in src/parser.js.'), true);
  assert.equal(numericParsingRequest('Parse JSON and fix the display.'), false);
  assert.equal(numericParsingRequest('Fix currency formatting.'), false);
  let handler;
  numericGuidance({ on(name, fn) { assert.equal(name, 'before_agent_start'); handler = fn; } });
  const options = { selectedTools: ['superbash'], toolGuidelines: {} };
  handler({ prompt: 'Fix parseAmount.', systemPromptOptions: options });
  assert.match(options.toolGuidelines.superbash[0], /exact values/);
  const withoutShell = { selectedTools: [], toolGuidelines: {} };
  handler({ prompt: 'Fix parseAmount.', systemPromptOptions: withoutShell });
  assert.deepEqual(withoutShell.toolGuidelines, {});
});

test('wrapper limits decimal guidance to identified JavaScript and TypeScript work', () => {
  assert.equal(decimalParsingRequest('Fix parseAmount in src/amount.js.'), true);
  assert.equal(decimalParsingRequest('Implement numeric parsing in src/duration.ts.'), true);
  assert.equal(decimalParsingRequest('Fix numeric parsing in parser.py.'), false);
  assert.equal(decimalParsingRequest('Parse JSON in src/main.js.'), false);
  assert.equal(decimalParsingRequest('Fix currency formatting in src/main.js.'), false);
});

for (const [name, guidance, expected] of [
  ['precision', numericGuidance, 'validate exact values and safe integer bounds'],
  ['exact decimal', exactGuidance, 'scale with BigInt'],
  ['wrapper', undefined, 'scale with BigInt'],
]) test(`${name} guidance reaches the Pi request`, async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  let requestMessages = '';
  runtime.registerProvider('numeric-fixture', {
    baseUrl: 'http://127.0.0.1:1', apiKey: 'offline-fixture', api: 'numeric-fixture-api',
    models: [{ id: 'local', name: 'Local', input: ['text'], cost, contextWindow: 64000, maxTokens: 100, reasoning: false }],
    streamSimple(model, context) {
      requestMessages = JSON.stringify(context.messages);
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
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: guidance ? [superbash, guidance] : [superbash] });
  let session;
  try {
    await loader.reload();
    ({ session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
      model: runtime.getModel('numeric-fixture', 'local'), settingsManager: settings, resourceLoader: loader,
      sessionManager: SessionManager.inMemory() }));
    await session.bindExtensions({});
    await session.prompt('Fix parseAmount in src/amount.js.');
    assert.ok(requestMessages.includes(expected));
  } finally {
    session?.dispose();
    await runtime.settleCredentialWrites();
  }
});
