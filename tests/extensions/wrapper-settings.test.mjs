import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';

test('wrapper settings expose only the shell at startup and retain feature commands', async () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const config = JSON.parse(readFileSync(new URL('../../settings.json', import.meta.url), 'utf8'));
  const settings = SettingsManager.inMemory({ extensions: config.extensions, defaultTools: config.defaultTools, packages: [] });
  const loader = new DefaultResourceLoader({ cwd: root, agentDir: root, settingsManager: settings,
    disabledBuiltinExtensions: ['mcp', 'llama.cpp', 'codemode'], noSkills: true, noPromptTemplates: true,
    noThemes: true, noContextFiles: true });
  await loader.reload();
  assert.deepEqual(loader.getExtensions().errors, []);
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const modelRuntime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const { session } = await createAgentSession({ cwd: root, agentDir: root, modelRuntime, settingsManager: settings,
    resourceLoader: loader, sessionManager: SessionManager.inMemory() });
  try {
    await session.bindExtensions({});
    assert.deepEqual(session.getActiveToolNames(), ['superbash']);
    const commands = new Set(session.extensionRunner.getRegisteredCommands().map(command => command.name));
    for (const command of ['pets', 'browser', 'subagents', 'workers', 'handoff', 'goal', 'context', 'commands', 'pidx'])
      assert.ok(commands.has(command), `missing /${command}`);
    assert.ok(!commands.has('pet'), 'the duplicate /pet command should stay absent');
    for (const name of ['piread', 'piedit', 'piwrite']) assert.ok(!commands.has(name), `retired /${name} must stay absent`);
    const registered = new Set(session.getAllTools().map(tool => tool.name));
    for (const name of ['pidx', 'browser', 'subagent', 'piread', 'piedit', 'piwrite'])
      assert.ok(!registered.has(name), `${name} should load on demand`);
  } finally { session.dispose(); await modelRuntime.settleCredentialWrites(); }
});
