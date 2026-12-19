import test from "node:test";
import assert from "node:assert/strict";
import goalExtension from "../../extensions/goal/index.ts";
import { GOAL_ENTRY, readGoal } from "../../extensions/goal/state.ts";
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

function harness(initial = [], ui = false) {
  let branch = [...initial], active = ["superbash"];
  const events = new Map(), commands = new Map(), tools = new Map();
  const prompts = [], notices = [], statuses = [];
  const ctx = { hasUI: ui, model: {}, isIdle: () => true, hasPendingMessages: () => false,
    sessionManager: { getBranch: () => branch },
    ui: { notify: (...args) => notices.push(args), setStatus: (...args) => statuses.push(args),
      select: async (_title, choices) => choices.includes("Pause") ? "Pause" : "Set goal",
      input: async () => "UI objective" } };
  const pi = {
    on: (name, fn) => events.set(name, fn),
    registerCommand: (name, fn) => commands.set(name, fn),
    registerTool: tool => tools.set(tool.name, tool),
    getActiveTools: () => active, setActiveTools: value => { active = value; },
    appendEntry: (customType, data) => branch.push({ type: "custom", customType, data }),
    sendMessage: (...args) => prompts.push(args),
  };
  goalExtension(pi);
  return { ctx, events, commands, tools, prompts, notices, statuses, pi,
    active: () => active, state: () => readGoal(branch),
    branch: value => { branch = value; }, entries: () => [...branch],
    command: args => commands.get("goal").handler(args, ctx),
    update: (status, evidence = "verified", blockerId = evidence) => tools.get("goal_update").execute("id", { status, evidence, blockerId }, undefined, undefined, ctx),
    settle: (aborted = false) => events.get("agent_settled")({ aborted }, ctx),
  };
}

test("goal starts on demand, continues, completes and restores branch state", async () => {
  const h = harness([], true);
  await h.events.get("session_start")({ reason: "new" }, h.ctx);
  assert.equal(h.tools.size, 0);
  await h.command("fix tests");
  assert.deepEqual(h.active(), ["superbash", "goal_update"]);
  assert.match(h.statuses.at(-1)[1], /Goal active/);
  assert.equal(h.prompts.length, 1);
  assert.equal(h.prompts[0][0].display, false);
  assert.equal(h.prompts[0][1].triggerTurn, true);
  await h.update("progress");
  h.settle();
  assert.equal(h.state().turns, 1);
  assert.equal(h.prompts.length, 2);
  const activeBranch = h.entries();
  await h.update("complete", "tests passed");
  h.settle();
  assert.equal(h.state().status, "complete");
  assert.deepEqual(h.active(), ["superbash"]);
  assert.equal(h.prompts.length, 2);
  h.branch(activeBranch);
  await h.events.get("session_tree")({}, h.ctx);
  assert.equal(h.state().status, "active");
  assert.deepEqual(h.active(), ["superbash", "goal_update"]);
});

test("goal status records provider usage through the final run", async () => {
  const h = harness();
  await h.command("objective");
  await h.update("complete", "checks passed");
  h.events.get("agent_end")({ messages: [{ role: "assistant", usage: { totalTokens: 123, cost: { total: 0.02 } } }] }, h.ctx);
  h.settle();
  assert.equal(h.state().tokens, 123);
  assert.equal(h.state().cost, 0.02);
  assert.equal(h.state().turns, 1);
  await h.command("status");
  assert.match(h.notices.at(-1)[0], /Tokens: 123/);
});

test("missing provider usage is marked partial and survives restoration", async () => {
  const h = harness();
  await h.command("objective");
  h.events.get("agent_end")({ messages: [
    { role: "assistant", usage: { totalTokens: 12, cost: { total: 0.02 } } },
    { role: "assistant", usage: { totalTokens: 3 } },
    { role: "assistant" },
  ] }, h.ctx);
  assert.equal(h.state().tokens, 15);
  assert.equal(h.state().cost, 0.02);
  assert.equal(h.state().tokensIncomplete, true);
  assert.equal(h.state().costIncomplete, true);
  const restored = harness(h.entries());
  await restored.command("status");
  assert.match(restored.notices.at(-1)[0], /Tokens: 15 \(partial\).*Cost estimate: \$0\.0200 \(partial\)/);
});

test("completion is committed only after a successful run settles", async () => {
  const h = harness();
  await h.command("objective");
  await h.update("complete", "checks passed");
  assert.equal(h.state().status, "active");
  h.settle(true);
  assert.equal(h.state().status, "paused");
  assert.equal(h.state().note, "Run aborted");
  await h.command("resume");
  h.events.get("agent_start")({}, h.ctx);
  await h.update("complete", "checks passed again");
  h.events.get("agent_end")({ messages: [{ role: "assistant", stopReason: "error" }] }, h.ctx);
  h.settle();
  assert.equal(h.state().status, "paused");
  assert.equal(h.state().note, "Provider or agent error");
  await h.command("resume");
  h.events.get("agent_start")({}, h.ctx);
  await h.update("complete", "verified");
  h.settle();
  assert.equal(h.state().status, "complete");
});

test("tool activity after a completion audit requires a fresh audit", async () => {
  const h = harness();
  await h.command("objective");
  await h.update("complete", "tests passed");
  h.events.get("tool_execution_end")({ toolName: "superbash" }, h.ctx);
  h.settle();
  assert.equal(h.state().status, "active");
  assert.match(h.state().note, /Verify the current state again/);
  await h.update("complete", "tests passed after the change");
  h.events.get("tool_execution_end")({ toolName: "goal_update" }, h.ctx);
  h.settle();
  assert.equal(h.state().status, "complete");
});

test("status during a run preserves pending progress and completion accounting", async () => {
  const h = harness();
  await h.command("objective");
  await h.update("progress", "first check passed");
  await h.command("status");
  h.settle();
  assert.equal(h.state().idleTurns, 0);
  assert.equal(h.state().lastProgress, "first check passed");
  await h.update("complete", "all checks passed");
  await h.command("status");
  h.events.get("agent_end")({ messages: [{ role: "assistant", usage: { totalTokens: 17, cost: { total: 0.01 } } }] }, h.ctx);
  h.settle();
  assert.equal(h.state().tokens, 17);
  assert.equal(h.state().turns, 2);
});

test("replacing a goal during a run waits for delivery before accepting updates", async () => {
  const h = harness();
  await h.command("old objective");
  h.ctx.isIdle = () => false;
  await h.command("new objective");
  await assert.rejects(h.update("complete"), /not started/);
  assert.equal(h.prompts.length, 1);
  h.events.get("agent_end")({ messages: [{ role: "assistant", usage: { totalTokens: 10, cost: { total: 0.01 } } }] }, h.ctx);
  h.settle();
  assert.equal(h.state().turns, 0);
  assert.equal(h.state().tokens, 0);
  assert.equal(h.prompts.length, 2);
  h.events.get("agent_start")({}, h.ctx);
  await h.update("progress", "new check passed");
  const usage = { totalTokens: 10, cost: { total: 0.01 } };
  h.events.get("agent_end")({ messages: [{ role: "assistant", usage }] }, h.ctx);
  h.settle();
  assert.equal(h.state().tokens, 10);
  assert.equal(h.state().turns, 1);
});

test("an aborted previous run does not launch the replacement goal", async () => {
  const h = harness();
  h.ctx.isIdle = () => false;
  await h.command("replacement");
  h.settle(true);
  assert.equal(h.state().status, "paused");
  assert.equal(h.prompts.length, 0);
});

test("a goal without a selected model pauses without sending a prompt", async () => {
  const h = harness();
  h.ctx.model = undefined;
  await h.command("objective");
  assert.equal(h.state().status, "paused");
  assert.match(h.state().note, /Select a model/);
  assert.equal(h.prompts.length, 0);
  assert.deepEqual(h.active(), ["superbash"]);
  h.ctx.model = {};
  await h.command("resume");
  assert.equal(h.state().status, "active");
  assert.equal(h.prompts.length, 1);
});

test("blocks only after three consecutive reports and pauses on abort", async () => {
  const h = harness();
  await h.command("objective");
  await assert.rejects(h.update("blocked", " "), /Evidence/);
  await h.update("blocked"); h.settle();
  await h.update("progress"); h.settle();
  for (let i = 0; i < 3; i++) { await h.update("blocked"); h.settle(); }
  assert.equal(h.state().status, "blocked");
  const count = h.prompts.length;
  await h.command("resume");
  assert.equal(h.prompts.length, count + 1);
  h.settle(true);
  assert.equal(h.state().status, "paused");
  assert.deepEqual(h.active(), ["superbash"]);
});

test("different blockers reset the count and saved entries remain immutable", async () => {
  const h = harness();
  await h.command("objective");
  const first = h.entries()[0];
  await h.update("blocked", "missing dependency"); h.settle();
  await h.update("blocked", "provider unavailable"); h.settle();
  assert.equal(h.state().blockedTurns, 1);
  assert.equal(first.data.turns, 0);
  assert.equal(first.data.note, "");
});

test("the same blocker counts across different evidence wording and restoration", async () => {
  const h = harness();
  await h.command("objective");
  await h.update("blocked", "Provider unavailable", "provider-down"); h.settle();
  const restored = harness(h.entries());
  await restored.events.get("session_start")({ reason: "resume" }, restored.ctx);
  await restored.update("blocked", "Connection still refused", "provider-down"); restored.settle();
  await restored.update("blocked", "Provider remains offline", "provider-down"); restored.settle();
  assert.equal(restored.state().status, "blocked");
  assert.equal(restored.state().blockedTurns, 3);
  await restored.command("resume");
  assert.equal(restored.state().blockerId, "");
});

test("repeated evidence requests a fresh audit and keeps the goal active", async () => {
  const h = harness();
  await h.command("objective");
  for (let i = 0; i < 4; i++) { await h.update("progress", "same check passed"); h.settle(); }
  assert.equal(h.state().status, "active");
  assert.equal(h.state().idleTurns, 3);
  assert.match(h.prompts.at(-1)[0].content, /no new evidence.*Inspect current state/);
  await h.command("pause");
  assert.equal(h.state().status, "paused");
});

test("resuming an active session schedules continuation once", async () => {
  const h = harness();
  await h.command("objective");
  const restored = harness(h.entries());
  await restored.events.get("session_start")({ reason: "resume" }, restored.ctx);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(restored.prompts.length, 1);
  assert.deepEqual(restored.active(), ["superbash", "goal_update"]);
});

test("interactive pause, clear and no-update continuation", async () => {
  const h = harness([], true);
  await h.command("");
  assert.equal(h.state().objective, "UI objective");
  await h.command("");
  assert.equal(h.state().status, "paused");
  await h.command("resume");
  h.settle(); h.settle(); h.settle();
  assert.equal(h.state().status, "active");
  assert.match(h.prompts.at(-1)[0].content, /no new evidence/);
  await h.command("clear");
  assert.equal(h.state(), undefined);
  assert.equal(h.entries().at(-1).customType, GOAL_ENTRY);
});

test("explicit set works in headless mode without creating a goal named set", async () => {
  const h = harness();
  await h.command("set");
  assert.equal(h.state(), undefined);
  assert.match(h.notices.at(-1)[0], /set <objective>/);
  await h.command("set verify the build");
  assert.equal(h.state().objective, "verify the build");
  assert.equal(h.prompts.length, 1);
});

test("the interactive menu shows the current goal state", async () => {
  const h = harness([], true);
  await h.command("verify the build");
  let title;
  h.ctx.ui.select = async value => { title = value; return undefined; };
  await h.command("");
  assert.match(title, /Goal active.*verify the build/);
  assert.equal(h.state().status, "active");
});

test("Pi SDK activates goal tool only while a goal is active", async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const modelRuntime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const settings = SettingsManager.inMemory({ defaultTools: ["-read", "-write", "-edit", "-bash"] });
  const prompts = [];
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: [api => goalExtension(new Proxy(api, { get(target, key) {
      return key === "sendMessage" ? (...args) => prompts.push(args) : Reflect.get(target, key);
    } }))] });
  await loader.reload();
  const manager = SessionManager.inMemory();
  const model = { id: "fixture", name: "Fixture", provider: "fixture", api: "fixture-api", baseUrl: "http://127.0.0.1:1",
    input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 32000, maxTokens: 100, reasoning: false };
  const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime, model,
    settingsManager: settings, resourceLoader: loader, sessionManager: manager });
  try {
    await session.bindExtensions({});
    assert.ok(!session.getActiveToolNames().includes("goal_update"));
    await session.prompt("/goal verify implementation");
    assert.ok(session.getActiveToolNames().includes("goal_update"));
    assert.equal(readGoal(manager.getBranch()).objective, "verify implementation");
    assert.equal(prompts.length, 1);
    await session.prompt("/goal pause");
    assert.ok(!session.getActiveToolNames().includes("goal_update"));
    await session.prompt("/goal resume");
    assert.ok(session.getActiveToolNames().includes("goal_update"));
    await session.prompt("/goal clear");
    assert.equal(readGoal(manager.getBranch()), undefined);
  } finally { session.dispose(); await modelRuntime.settleCredentialWrites(); }
});

test("Pi runs a goal continuation and stops after completion using a local provider", async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const modelRuntime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0.01 };
  let calls = 0;
  modelRuntime.registerProvider("goal-fixture", {
    baseUrl: "http://127.0.0.1:1", apiKey: "offline-fixture", api: "goal-fixture-api",
    models: [{ id: "local", name: "Local", input: ["text"], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model) {
      const step = calls++;
      const tool = step === 0 || step === 2;
      const content = tool ? [{ type: "toolCall", id: `goal-${step}`, name: "goal_update",
        arguments: { status: step === 0 ? "progress" : "complete", evidence: "fixture verification" } }]
        : [{ type: "text", text: "Done with this run" }];
      const reason = tool ? "toolUse" : "stop";
      const message = { role: "assistant", content, stopReason: reason, provider: model.provider,
        api: model.api, model: model.id, timestamp: Date.now(),
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost } };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      stream.push({ type: "done", reason, message });
      stream.end();
      return stream;
    },
  });
  const settings = SettingsManager.inMemory({ defaultTools: ["-read", "-write", "-edit", "-bash"] });
  const manager = SessionManager.inMemory();
  let finish;
  const finished = new Promise(resolve => { finish = resolve; });
  const observer = pi => pi.on("agent_settled", () => { if (readGoal(manager.getBranch())?.status === "complete") finish(); });
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: [goalExtension, observer] });
  await loader.reload();
  const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime,
    model: modelRuntime.getModel("goal-fixture", "local"), settingsManager: settings, resourceLoader: loader, sessionManager: manager });
  let timer;
  try {
    await session.bindExtensions({});
    await session.prompt("/goal verify implementation");
    await Promise.race([finished, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Goal did not finish")), 5000); })]);
    assert.equal(calls, 4);
    assert.equal(readGoal(manager.getBranch()).turns, 2);
    assert.equal(readGoal(manager.getBranch()).tokens, 8);
    assert.ok(Math.abs(readGoal(manager.getBranch()).cost - 0.04) < 1e-9);
    assert.ok(!session.getActiveToolNames().includes("goal_update"));
  } finally { clearTimeout(timer); session.dispose(); await modelRuntime.settleCredentialWrites(); }
});

test("Pi rechecks completion when a later tool changes state", async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  let calls = 0, changes = 0;
  runtime.registerProvider("goal-audit-fixture", {
    baseUrl: "http://127.0.0.1:1", apiKey: "offline-fixture", api: "goal-audit-api",
    models: [{ id: "local", name: "Local", input: ["text"], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model) {
      const step = calls++;
      const content = step === 0 || step === 2 ? [{ type: "toolCall", id: `audit-${step}`, name: "goal_update",
        arguments: { status: "complete", evidence: "checked state" } }]
        : step === 1 ? [{ type: "toolCall", id: "change", name: "fixture_change", arguments: {} }]
        : [{ type: "text", text: "Finished" }];
      const reason = step < 3 ? "toolUse" : "stop";
      const message = { role: "assistant", content, stopReason: reason, provider: model.provider, api: model.api,
        model: model.id, timestamp: Date.now(), usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost } };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      stream.push({ type: "done", reason, message }); stream.end(); return stream;
    },
  });
  const manager = SessionManager.inMemory();
  let finish;
  const finished = new Promise(resolve => { finish = resolve; });
  const fixture = pi => {
    pi.registerTool({ name: "fixture_change", label: "Fixture change", description: "Change fixture state",
      parameters: { type: "object", properties: {} }, async execute() { changes++; return { content: [{ type: "text", text: "changed" }] }; } });
    pi.on("agent_settled", () => { if (readGoal(manager.getBranch())?.status === "complete") finish(); });
  };
  const settings = SettingsManager.inMemory();
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: [goalExtension, fixture] });
  await loader.reload();
  const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime: runtime,
    model: runtime.getModel("goal-audit-fixture", "local"), settingsManager: settings, resourceLoader: loader, sessionManager: manager });
  let timer;
  try {
    await session.bindExtensions({});
    await session.prompt("/goal verify fixture");
    await Promise.race([finished, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Goal did not finish")), 5000); })]);
    assert.equal(changes, 1);
    assert.equal(calls, 4);
  } finally { clearTimeout(timer); session.dispose(); await runtime.settleCredentialWrites(); }
});

test("Pi pauses a goal after a non-retryable provider error", async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const modelRuntime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  let calls = 0;
  modelRuntime.registerProvider("goal-error-fixture", {
    baseUrl: "http://127.0.0.1:1", apiKey: "offline-fixture", api: "goal-error-api",
    models: [{ id: "local", name: "Local", input: ["text"], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model) {
      calls++;
      const message = { role: "assistant", content: [], stopReason: "error", errorMessage: "Invalid request fixture",
        provider: model.provider, api: model.api, model: model.id, timestamp: Date.now(),
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost } };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "error", reason: "error", error: message });
      stream.end();
      return stream;
    },
  });
  const settings = SettingsManager.inMemory();
  const manager = SessionManager.inMemory();
  let finish;
  const finished = new Promise(resolve => { finish = resolve; });
  const observer = pi => pi.on("agent_settled", () => { if (readGoal(manager.getBranch())?.status === "paused") finish(); });
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: [goalExtension, observer] });
  await loader.reload();
  const { session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime,
    model: modelRuntime.getModel("goal-error-fixture", "local"), settingsManager: settings, resourceLoader: loader, sessionManager: manager });
  let timer;
  try {
    await session.bindExtensions({});
    await session.prompt("/goal verify implementation");
    await Promise.race([finished, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Goal did not pause")), 5000); })]);
    assert.equal(calls, 1);
    assert.match(readGoal(manager.getBranch()).note, /error/i);
    assert.ok(!session.getActiveToolNames().includes("goal_update"));
  } finally { clearTimeout(timer); session.dispose(); await modelRuntime.settleCredentialWrites(); }
});

test("Pi defers a replacement goal until the current run settles", async () => {
  const credentials = { async read() {}, async modify(_p, fn) { return fn(undefined); }, async delete() {}, async list() { return []; } };
  const modelRuntime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false });
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  let calls = 0;
  modelRuntime.registerProvider("goal-replace-fixture", {
    baseUrl: "http://127.0.0.1:1", apiKey: "offline-fixture", api: "goal-replace-api",
    models: [{ id: "local", name: "Local", input: ["text"], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model) {
      const step = calls++;
      const tool = step === 1;
      const content = tool ? [{ type: "toolCall", id: "complete", name: "goal_update",
        arguments: { status: "complete", evidence: "replacement verified" } }] : [{ type: "text", text: "Finished" }];
      const reason = tool ? "toolUse" : "stop";
      const message = { role: "assistant", content, stopReason: reason, provider: model.provider,
        api: model.api, model: model.id, timestamp: Date.now(),
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost } };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      stream.push({ type: "done", reason, message });
      stream.end();
      return stream;
    },
  });
  const settings = SettingsManager.inMemory();
  const manager = SessionManager.inMemory();
  let session, replaced = false, finish;
  const finished = new Promise(resolve => { finish = resolve; });
  const observer = pi => {
    pi.on("turn_end", async () => {
      if (!replaced) { replaced = true; await session.prompt("/goal replacement"); }
    });
    pi.on("agent_settled", () => { if (readGoal(manager.getBranch())?.status === "complete") finish(); });
  };
  const loader = new DefaultResourceLoader({ cwd: process.cwd(), agentDir: process.cwd(), settingsManager: settings,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
    extensionFactories: [goalExtension, observer] });
  await loader.reload();
  ({ session } = await createAgentSession({ cwd: process.cwd(), agentDir: process.cwd(), modelRuntime,
    model: modelRuntime.getModel("goal-replace-fixture", "local"), settingsManager: settings, resourceLoader: loader, sessionManager: manager }));
  let timer;
  try {
    await session.bindExtensions({});
    await session.prompt("/goal original");
    await Promise.race([finished, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Replacement did not finish")), 5000); })]);
    const goal = readGoal(manager.getBranch());
    assert.equal(goal.objective, "replacement");
    assert.equal(goal.turns, 1);
    assert.equal(goal.tokens, 4);
    assert.equal(calls, 3);
  } finally { clearTimeout(timer); session.dispose(); await modelRuntime.settleCredentialWrites(); }
});
