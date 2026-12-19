import test from 'node:test';
import assert from 'node:assert/strict';
import { registerOnDemandExtensions } from '../../extensions/shared/on-demand-extensions.ts';
import registersuperbash from '../../extensions/superbash/index.ts';
import browserLazy from '../../extensions/chrome-devtools-mcp/index.ts';
import subagentsLazy from '../../extensions/subagents/index.ts';
import pidxLazy from '../../extensions/pidx/index.ts';
import petLazy from '../../extensions/pet/index.ts';
import handoffLazy from '../../extensions/handoff/index.ts';
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';

function harness(branch = []) {
  const commands = new Map(), tools = new Map(), events = new Map(), notices = [];
  let active = ['superbash'];
  const pi = {
    registerCommand: (name, value) => commands.set(name, value),
    registerTool: value => tools.set(value.name, value),
    getCommands: () => [...commands.keys()].map(name => ({ name })),
    getAllTools: () => [...tools.keys()].map(name => ({ name })),
    getActiveTools: () => active,
    setActiveTools: value => { active = value; },
    appendEntry: () => {},
    on: (name, fn) => events.set(name, fn),
  };
  const ctx = { cwd: process.cwd(), hasUI: false, ui: { notify: (...args) => notices.push(args) } };
  registerOnDemandExtensions(pi);
  const start = events.get('session_start')?.({}, { ...ctx, sessionManager: { getBranch: () => branch } });
  return { pi, commands, tools, events, notices, ctx, start, run: args => commands.get('extension').handler(args, ctx) };
}

test('media trigger loads on first use and remains available', async () => {
  const h = harness();
  assert.equal(h.tools.size, 0);
  assert.equal(h.commands.has('media'), true);
  assert.deepEqual(h.pi.getActiveTools(), ['superbash']);
  await h.commands.get('media').handler('on', h.ctx);
  assert.deepEqual(h.pi.getActiveTools(), ['superbash', 'view_image']);
  await h.commands.get('media').handler('off', h.ctx);
  assert.deepEqual(h.pi.getActiveTools(), ['superbash']);
  await h.run('on media-viewer');
  assert.equal(h.notices.at(-1)[1], 'info');
});

test('unknown extensions and unconfirmed self-heal do not initialize', async () => {
  const h = harness();
  await h.run('on ../../anything');
  assert.equal(h.notices.at(-1)[1], 'warning');
  await h.run('on self-heal');
  assert.match(h.notices.at(-1)[0], /not loaded/);
  assert.deepEqual([...h.events.keys()], ['session_tree', 'session_start']);
});

test('native tools activate on request without dropping existing tools', async () => {
  const h = harness();
  await h.commands.get('piread').handler('', h.ctx);
  assert.equal(h.tools.has('piread'), true);
  assert.deepEqual(h.pi.getActiveTools(), ['superbash', 'piread']);
  await h.commands.get('piread').handler('', h.ctx);
  assert.deepEqual(h.pi.getActiveTools(), ['superbash', 'piread']);
});

test('resume restores only the last recorded opt-in for each native tool', async () => {
  const message = (added, removed) => ({ type: 'message', message: { role: 'system',
    toolsAdded: added.map(name => ({ name })), toolsRemoved: removed } });
  const h = harness([
    message(['piread', 'piedit'], []),
    message(['piwrite'], ['piedit']),
    message([], ['piread']),
  ]);
  await h.start;
  assert.deepEqual(h.pi.getActiveTools(), ['superbash', 'piwrite']);
  assert.equal(h.tools.has('piread'), false);
  assert.equal(h.tools.has('piedit'), false);
});

test('Pi runtime exposes only explicitly enabled tools without a model call', async () => {
  const credentials = {
    async read() {}, async modify(_provider, update) { return update(undefined); },
    async delete() {}, async list() { return []; },
  };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: [registersuperbash] });
  await loader.reload();
  const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
    settingsManager: settings, resourceLoader: loader, sessionManager: SessionManager.inMemory() });
  try {
    await session.bindExtensions({});
    assert.deepEqual(session.getActiveToolNames(), ['superbash']);
    await session.prompt('/piread');
    assert.deepEqual(session.getActiveToolNames(), ['superbash', 'piread']);
    await session.prompt('/extension on piwrite');
    assert.deepEqual(session.getActiveToolNames(), ['superbash', 'piread', 'piwrite']);
    await session.prompt('/piwrite');
    assert.deepEqual(session.getActiveToolNames(), ['superbash', 'piread', 'piwrite']);
    session.setActiveToolsByName(['superbash']);
    await session.prompt('/piread');
    assert.deepEqual(session.getActiveToolNames(), ['superbash', 'piread']);
  } finally { session.dispose(); await runtime.settleCredentialWrites(); }
});

test('tree navigation restores lazy tools requested on the target branch', async () => {
  const credentials = {
    async read() {}, async modify(_provider, update) { return update(undefined); },
    async delete() {}, async list() { return []; },
  };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: [registersuperbash, pidxLazy] });
  await loader.reload();
  const manager = SessionManager.inMemory();
  const root = manager.appendMessage({ role: 'user', content: 'root', timestamp: 1 });
  const target = manager.appendMessage({ role: 'system', content: '', timestamp: 2,
    toolsAdded: ['piread', 'pidx'].map(name => ({ name, description: name, parameters: { type: 'object', properties: {} } })) });
  manager.branch(root);
  const other = manager.appendMessage({ role: 'user', content: 'other branch', timestamp: 3 });
  const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
    settingsManager: settings, resourceLoader: loader, sessionManager: manager });
  try {
    await session.bindExtensions({});
    assert.deepEqual(session.getActiveToolNames(), ['superbash']);
    assert.equal((await session.navigateTree(target)).cancelled, false);
    assert.deepEqual([...session.getActiveToolNames()].sort(), ['pidx', 'piread', 'superbash']);
    assert.equal((await session.navigateTree(other)).cancelled, false);
    assert.deepEqual(session.getActiveToolNames(), ['superbash']);
    assert.equal((await session.navigateTree(target)).cancelled, false);
    assert.deepEqual([...session.getActiveToolNames()].sort(), ['pidx', 'piread', 'superbash']);
    await session.prompt('/pidx off');
    assert.deepEqual([...session.getActiveToolNames()].sort(), ['piread', 'superbash']);
    await session.prompt('/pidx on');
    assert.deepEqual([...session.getActiveToolNames()].sort(), ['pidx', 'piread', 'superbash']);
  } finally { session.dispose(); await runtime.settleCredentialWrites(); }
});

test('manual feature commands expose tools only after opt-in in the Pi runtime', async () => {
  const credentials = {
    async read() {}, async modify(_provider, update) { return update(undefined); },
    async delete() {}, async list() { return []; },
  };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: [registersuperbash, petLazy, browserLazy, subagentsLazy, handoffLazy, pidxLazy] });
  await loader.reload();
  const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
    settingsManager: settings, resourceLoader: loader, sessionManager: SessionManager.inMemory() });
  try {
    await session.bindExtensions({});
    const active = () => [...session.getActiveToolNames()].sort();
    const registered = () => session.getAllTools().map(tool => tool.name).sort();
    assert.deepEqual(active(), ['superbash']);
    assert.equal(registered().some(name => ['browser', 'pidx', 'subagent', 'subagent_message'].includes(name)), false);
    await session.prompt('/pidx status');
    assert.deepEqual(active(), ['superbash']);
    assert.equal(registered().includes('pidx'), true);
    await session.prompt('/browser on');
    assert.deepEqual(active(), ['browser', 'superbash']);
    await session.prompt('/subagents on');
    assert.deepEqual(active(), ['browser', 'subagent', 'subagent_message', 'superbash']);
    await session.prompt('/pidx on');
    assert.deepEqual(active(), ['browser', 'pidx', 'subagent', 'subagent_message', 'superbash']);
    await session.prompt('/subagents off');
    await session.prompt('/pidx off');
    assert.deepEqual(active(), ['browser', 'superbash']);
  } finally { session.dispose(); await runtime.settleCredentialWrites(); }
});

test('manual browser and worker schemas follow the selected branch', async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: [registersuperbash, browserLazy, subagentsLazy] });
  await loader.reload();
  const manager = SessionManager.inMemory();
  const root = manager.appendMessage({ role: 'user', content: 'root', timestamp: 1 });
  const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
    settingsManager: settings, resourceLoader: loader, sessionManager: manager });
  try {
    await session.bindExtensions({});
    await session.prompt('/browser on');
    await session.prompt('/subagents on');
    const enabled = manager.getLeafId();
    const active = () => [...session.getActiveToolNames()].sort();
    assert.deepEqual(active(), ['browser', 'subagent', 'subagent_message', 'superbash']);
    assert.equal((await session.navigateTree(root)).cancelled, false);
    assert.deepEqual(active(), ['superbash']);
    assert.equal((await session.navigateTree(enabled)).cancelled, false);
    assert.deepEqual(active(), ['browser', 'subagent', 'subagent_message', 'superbash']);
  } finally { session.dispose(); await runtime.settleCredentialWrites(); }
});

test('native tool opt-ins survive a fresh session and stay on their branch', async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
  const manager = SessionManager.inMemory();
  const root = manager.appendMessage({ role: 'user', content: 'root', timestamp: 1 });
  const open = async () => {
    const freshLoader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
      noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
      extensionFactories: [registersuperbash] });
    await freshLoader.reload();
    return createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
      settingsManager: settings, resourceLoader: freshLoader, sessionManager: manager });
  };
  let { session } = await open();
  try {
    await session.bindExtensions({});
    await session.prompt('/piread');
    await session.prompt('/extension on piwrite');
    session.dispose();
    ({ session } = await open());
    await session.bindExtensions({});
    const active = () => [...session.getActiveToolNames()].sort();
    assert.deepEqual(active(), ['piread', 'piwrite', 'superbash']);
    assert.equal((await session.navigateTree(root)).cancelled, false);
    assert.deepEqual(active(), ['superbash']);
  } finally { session.dispose(); await runtime.settleCredentialWrites(); }
});

test('media opt-in restores in a fresh session and follows branch selection', async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const settings = SettingsManager.inMemory({ defaultTools: ['-read', '-write', '-edit', '-bash'] });
  const manager = SessionManager.inMemory();
  const root = manager.appendMessage({ role: 'user', content: 'root', timestamp: 1 });
  const open = async () => {
    const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
      noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
      extensionFactories: [registersuperbash] });
    await loader.reload();
    return createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
      settingsManager: settings, resourceLoader: loader, sessionManager: manager });
  };
  let { session } = await open();
  try {
    await session.bindExtensions({});
    await session.prompt('/media on');
    const enabled = manager.getLeafId();
    session.dispose();
    ({ session } = await open());
    await session.bindExtensions({});
    const active = () => [...session.getActiveToolNames()].sort();
    assert.deepEqual(active(), ['superbash', 'view_image']);
    await session.navigateTree(root);
    assert.deepEqual(active(), ['superbash']);
    await session.navigateTree(enabled);
    assert.deepEqual(active(), ['superbash', 'view_image']);
    await session.prompt('/media off');
    assert.deepEqual(active(), ['superbash']);
  } finally { session.dispose(); await runtime.settleCredentialWrites(); }
});
