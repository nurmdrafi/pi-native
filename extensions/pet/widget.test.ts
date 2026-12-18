import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import sharp from "sharp";
import pet, { registerPet } from "./runtime.ts";
import type { OpenOverlay, OverlayCallbacks } from "./overlay.ts";
import { clearPetCache } from "./sprites.ts";

async function fixture(t: TestContext, register = pet) {
  clearPetCache();
  const sheet = await sharp({ create: { width: 1536, height: 1872, channels: 4, background: "transparent" } })
    .webp().toBuffer();
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(sheet));
  const notifications: string[] = [];
  type Widget = { render: (width: number) => readonly string[] };
  let widget: Widget | undefined;
  const ctx = { mode: "tui", ui: {
    setWidget(_key: string, factory?: (tui: object, theme: object) => Widget) {
      widget = factory?.({ requestRender() {} }, { fg: (_color: string, value: string) => value });
    },
    notify: (text: string) => notifications.push(text),
    select: async (_title: string, items: string[]) => {
      assert.equal(items.length, 8);
      return "Dewey";
    },
  } };
  type Handler = (event: object | undefined, context: typeof ctx) => void;
  const handlers = new Map<string, Handler>();
  type Submit = (command: string, context: typeof ctx) => Promise<void>;
  const commands = new Map<string, Submit>();
  register({
    on: (name: string, handler: Handler) => handlers.set(name, handler),
    registerCommand(name: string, { handler }: { handler: Submit }) {
      commands.set(name, handler);
    },
  } as unknown as ExtensionAPI);
  assert.deepEqual([...commands.keys()], ["pet", "pets"]);
  assert.equal(commands.get("pet"), commands.get("pets"));
  t.after(() => handlers.get("session_shutdown")!(undefined, ctx));
  const title = () => widget?.render(30)[0];
  const event = (name: string, payload?: object, mode = ctx.mode) => handlers.get(name)!(payload, { ...ctx, mode });
  return { fetch, title, event, notifications, submit: (command: string) => commands.get("pets")!(command, ctx) };
}

// Exercise the registered command and lifecycle handlers without a model or a terminal.
test("terminal widget reacts to Pi, supports choosing, and hides cleanly", async (t) => {
  const { fetch, title, event, notifications, submit } = await fixture(t);
  assert.equal(fetch.mock.callCount(), 0);
  await submit("widget");
  assert.equal(title(), "Codex | Idle");
  event("agent_start");
  assert.equal(title(), "Codex | Thinking");
  event("tool_execution_start", { toolCallId: "one" });
  assert.equal(title(), "Codex | Using tools");
  event("ui_prompt_start");
  assert.equal(title(), "Codex | Needs input");
  event("ui_prompt_end");
  event("tool_execution_end", { toolCallId: "one" });
  event("agent_settled", { aborted: false });
  assert.equal(title(), "Codex | Ready");
  await submit("pet");
  assert.equal(title(), "Codex | Purr");
  await submit("feed");
  assert.equal(title(), "Codex | Fed");
  await submit("choose");
  assert.equal(title(), "Dewey | Idle");
  await submit("hide");
  assert.equal(title(), undefined);
  await submit("pet");
  assert.match(notifications[0], /Show a companion first/);
});

test("desktop overlay receives activity, sends reactions, and closes with Pi", async (t) => {
  let click!: OverlayCallbacks["react"];
  let remote!: OverlayCallbacks["remote"];
  const displays: { label: string; frames: number | undefined }[] = [];
  const close = t.mock.fn();
  let fail = true;
  const launch = t.mock.fn<OpenOverlay>(async (_mode, _signal, react) => {
    if (fail) throw new Error("No frontmost Rex window");
    click = react.react;
    remote = react.remote;
    return { role: "owner", display: (_index, label, frames) => displays.push({ label, frames: frames?.size }), close };
  });
  const { submit, title, event, notifications } = await fixture(t, (pi) => registerPet(pi, launch));
  await submit("widget");
  assert.equal(launch.mock.callCount(), 0);
  await submit("overlay");
  assert.equal(launch.mock.calls[0].arguments[0], "attached");
  assert.equal(title(), "Codex | Idle");
  assert.match(notifications[0], /No frontmost Rex window/);

  fail = false;
  await submit("show");
  assert.equal(launch.mock.calls[1].arguments[0], "detached");
  assert.equal(title(), undefined);
  assert.equal(displays[0].label, "Idle");
  assert.ok(displays[0].frames);
  event("agent_start");
  event("tool_execution_start", { toolCallId: "one" });
  event("ui_prompt_start");
  event("ui_prompt_end");
  event("tool_execution_end", { toolCallId: "one" });
  event("agent_settled", { aborted: false });
  click("pet");
  click("feed");
  assert.deepEqual(displays.slice(1).map(({ label }) => label), [
    "Thinking", "Using tools", "Needs input", "Using tools", "Thinking", "Ready", "Purr", "Fed",
  ]);
  assert.ok(displays.slice(1).every(({ frames }) => frames === undefined));
  remote([{ state: "running", label: "Using tools", at: Date.now() }]);
  assert.equal(displays.at(-1)?.label, "Fed");
  await submit("choose");
  assert.equal(displays.at(-1)?.label, "Using tools");
  assert.ok(displays.at(-1)?.frames);
  remote([]);
  assert.equal(displays.at(-1)?.label, "Idle");
  assert.equal(launch.mock.callCount(), 2);
  await submit("overlay");
  assert.equal(launch.mock.calls[2].arguments[0], "attached");
  assert.equal(close.mock.callCount(), 1);
  await submit("detach");
  assert.equal(launch.mock.calls[3].arguments[0], "detached");
  assert.equal(close.mock.callCount(), 2);
  await submit("widget");
  assert.equal(close.mock.callCount(), 3);
  assert.equal(title(), "Dewey | Idle");
  await submit("show");
  assert.equal(launch.mock.calls[4].arguments[0], "detached");
  event("session_shutdown");
  assert.equal(close.mock.callCount(), 4);
});

test("interactive startup opens a detached pet in the background", { timeout: 5_000 }, async (t) => {
  const close = t.mock.fn();
  let displayed!: () => void;
  const firstFrame = new Promise<void>((resolve) => { displayed = resolve; });
  const launch = t.mock.fn<OpenOverlay>(async () => ({ role: "owner", display: () => displayed(), close }));
  const { event, fetch, submit, title } = await fixture(t, (pi) => registerPet(pi, launch, true));

  event("session_start", { reason: "startup" }, "rpc");
  event("session_start", { reason: "reload" });
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(event("session_start", { reason: "startup" }), undefined);
  assert.equal(launch.mock.callCount(), 0);
  await firstFrame;
  assert.equal(launch.mock.calls[0].arguments[0], "detached");
  assert.equal(title(), undefined);

  await submit("hide");
  event("session_start", { reason: "new" });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(close.mock.callCount(), 1);
});

test("hide cancels an in-flight automatic launch", { timeout: 5_000 }, async (t) => {
  let starting!: (signal: AbortSignal) => void;
  let finish!: () => void;
  let closed!: () => void;
  const start = new Promise<AbortSignal>((resolve) => { starting = resolve; });
  const ready = new Promise<void>((resolve) => { finish = resolve; });
  const close = new Promise<void>((resolve) => { closed = resolve; });
  const display = t.mock.fn();
  const { event, submit, notifications } = await fixture(t, (pi) => {
    registerPet(pi, async (_mode, signal) => {
      starting(signal);
      await ready;
      return { role: "owner", display, close: closed };
    }, true);
  });

  event("session_start", { reason: "startup" });
  const signal = await start;
  await submit("hide");
  assert.ok(signal.aborted);
  finish();
  await close;
  assert.equal(display.mock.callCount(), 0);
  assert.deepEqual(notifications, []);
});

test("/pets toggle returns before desktop startup can take over the command", { timeout: 5000 }, async (t) => {
  let launchStarted!: (signal: AbortSignal) => void;
  const launched = new Promise<AbortSignal>((resolve) => { launchStarted = resolve; });
  const stop = t.mock.fn();
  const launch: OpenOverlay = async (_mode, signal) => {
    launchStarted(signal);
    await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    return { role: "owner", display: () => assert.fail("cancelled overlay must not display"), close: stop };
  };
  const { submit, title } = await fixture(t, (pi) => registerPet(pi, launch, false));
  await submit("toggle");
  const signal = await launched;
  assert.equal(signal.aborted, false);
  await submit("toggle");
  assert.equal(signal.aborted, true);
  assert.equal(title(), undefined);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(stop.mock.callCount(), 1);
});

test("/pets opens the chooser and /pets off hides the active pet", async (t) => {
  const { submit, title, notifications } = await fixture(t);
  await submit("widget");
  await submit("");
  assert.equal(title(), "Dewey | Idle");
  await submit("CODEX");
  assert.equal(title(), "Codex | Idle");
  await submit("missing");
  assert.equal(title(), "Codex | Idle");
  assert.match(notifications.at(-1)!, /Unknown pet/);
  await submit("off");
  assert.equal(title(), undefined);
});

test("a shared pet shows another session's unanswered prompt over local work", async (t) => {
  let updateRemote!: OverlayCallbacks["remote"];
  const states: string[] = [];
  const launch: OpenOverlay = async (_mode, _signal, callbacks) => {
    updateRemote = callbacks.remote;
    return { role: "owner", display: (_index, label) => states.push(label), close() {} };
  };
  const { submit, event } = await fixture(t, (pi) => registerPet(pi, launch, false));
  await submit("show");
  event("agent_start");
  assert.equal(states.at(-1), "Thinking");
  updateRemote([{ state: "waiting", label: "Needs input", at: Date.now() }]);
  assert.equal(states.at(-1), "Needs input");
  updateRemote([]);
  assert.equal(states.at(-1), "Thinking");
});
