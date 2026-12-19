// A Freehand-only SDK replay. The in-process provider never makes an HTTP request.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAssistantMessageEventStream, getCurrentTools } from '@earendil-works/pi-ai';
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';

const root = fileURLToPath(new URL('../', import.meta.url));
const [scratch, rawRounds = '100'] = process.argv.slice(2);
const rounds = Number(rawRounds);
assert(scratch && Number.isSafeInteger(rounds) && rounds >= 1 && rounds <= 100);
const profile = join(scratch, 'profile'), workspace = join(scratch, 'work');
mkdirSync(profile); mkdirSync(workspace);
for (const name of ['extensions', 'skills', 'prompts', 'AGENTS.md']) symlinkSync(join(root, name), join(profile, name));
const config = JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8'));
const settings = SettingsManager.inMemory({ extensions: config.extensions, defaultTools: config.defaultTools, packages: [] });
const credentials = { async read() {}, async modify(_path, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
const zero = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
let calls = 0, checked = 0, firstRequestAtMs, lastResultAtMs, firstResultBytes, lastResultBytes, resultBytes = 0;
const label = n => 'round-' + String(n).padStart(3, '0');
const sourceBytesPerCall = 4050;
runtime.registerProvider('tree-fixture', {
  baseUrl: 'http://127.0.0.1:1', apiKey: 'offline-fixture', api: 'tree-fixture-api',
  models: [{ id: 'local', name: 'Local', input: ['text'], cost: zero, contextWindow: 1000000, maxTokens: 200, reasoning: false }],
  streamSimple(model, context) {
    if (!calls) {
      firstRequestAtMs = Date.now();
      assert.deepEqual(getCurrentTools(context.messages).map(t => t.name), ['superbash']);
    } else {
      const last = context.messages.at(-1);
      assert.equal(last?.role, 'toolResult');
      assert.equal(last?.isError, false);
      const text = last.content.filter(x => x.type === 'text').map(x => x.text).join('\n');
      assert.ok(text.includes(label(calls)), 'missing or stale shell result');
      const bytes = Buffer.byteLength(text);
      firstResultBytes ??= bytes; lastResultBytes = bytes; resultBytes += bytes;
      checked++; lastResultAtMs = Date.now();
    }
    const done = calls === rounds;
    let content;
    if (done) content = [{ type: 'text', text: 'Replay complete.' }];
    else {
      calls++;
      const command = `sleep 0.04; printf '%s\\n' '${label(calls)}'; awk 'BEGIN{for(i=0;i<40;i++){for(j=0;j<100;j++)printf "x"; print ""}}'`;
      content = [{ type: 'toolCall', id: label(calls), name: 'superbash', arguments: { command } }];
    }
    const reason = done ? 'stop' : 'toolUse';
    const message = { role: 'assistant', content, stopReason: reason, provider: model.provider, api: model.api,
      model: model.id, timestamp: Date.now(), usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: zero } };
    const stream = createAssistantMessageEventStream();
    stream.push({ type: 'start', partial: { ...message, content: [] } });
    stream.push({ type: 'done', reason, message }); stream.end(); return stream;
  },
});
const loader = new DefaultResourceLoader({ cwd: workspace, agentDir: profile, settingsManager: settings,
  disabledBuiltinExtensions: ['mcp', 'llama.cpp', 'codemode'] });
let session;
try {
  await loader.reload();
  assert.deepEqual(loader.getExtensions().errors, []);
  ({ session } = await createAgentSession({ cwd: workspace, agentDir: profile, modelRuntime: runtime,
    model: runtime.getModel('tree-fixture', 'local'), settingsManager: settings, resourceLoader: loader,
    sessionManager: SessionManager.inMemory() }));
  await session.bindExtensions({});
  await session.prompt('Run the local deterministic tool replay.');
  assert.equal(checked, rounds);
  console.log(JSON.stringify({ rounds, checked, firstRequestAtMs, lastResultAtMs, sourceBytesPerCall, resultBytes,
    firstResultBytes, lastResultBytes }));
} finally { session?.dispose(); await runtime.settleCredentialWrites(); }
