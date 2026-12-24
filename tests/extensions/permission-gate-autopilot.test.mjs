import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { linkSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerPermissionGate as gate } from "../../extensions/permission-gate/index.ts";
import { setYolo, yoloActive } from "../../extensions/permission-gate/loader.ts";

function setup(t) {
  const scratch = mkdtempSync(join(tmpdir(), "pg-autopilot-"));
  const cwd = realpathSync(scratch);
  t.after(() => { setYolo(false); rmSync(scratch, { recursive: true, force: true }); });
  execFileSync("git", ["init", "-q", cwd]);
  for (const file of ["selected.txt", "other.txt", ".env", "auth.json", "credentials.json"])
    writeFileSync(join(cwd, file), "fixture\n");
  symlinkSync("selected.txt", join(cwd, "link.txt"));
  const hooks = new Map();
  const commands = new Map();
  const messages = [];
  let confirms = 0;
  let callId = 0;
  const ctx = {
    cwd, mode: "tui", hasUI: true, sessionManager: { getBranch: () => [] },
    ui: {
      notify: (text) => messages.push(text),
      editor: async () => assert.fail("Permission reports must stay read-only"),
      confirm: async () => { confirms++; return true; },
      custom: async (factory) => {
        const view = factory({ terminal: { rows: 30 } }, { fg: (_style, text) => text }, undefined, () => {});
        messages.push(view.render(160).join("\n"));
        view.dispose();
        return false;
      },
    },
  };
  gate({ on: (name, fn) => { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); }, registerCommand: (name, command) => commands.set(name, command) });
  const command = async (name, args, context = ctx) => {
    assert.ok(commands.has(name), `${name} is registered`);
    await commands.get(name).handler(args, context);
    return messages.at(-1);
  };
  const invoke = async (name, event = {}, context = ctx) => {
    for (const fn of hooks.get(name) ?? []) {
      const result = await fn({ type: name, ...event }, context);
      if (result !== undefined) return result;
    }
  };
  return { cwd, ctx, command, invoke, confirms: () => confirms,
    call: (toolName, input, extra) => invoke("tool_call", { toolName, input, toolCallId: `auto-${++callId}`, ...extra }),
    read: (file) => invoke("tool_call", { toolName: "piread", toolCallId: `auto-${++callId}`, input: { path: join(cwd, file), offset: 1, limit: 1 } }) };
}

test("shell, edits, and unknown tools never execute, confirm, or appear in review", async (t) => {
  const h = setup(t);
  assert.match(await h.command("autopilot", "on selected.txt"), /Autopilot ON/);
  let executions = 0;
  for (const name of ["bash", "superbash", "piedit", "tool-wrapper"]) {
    const result = await h.call(name, { command: "git reset --hard" });
    if (!result?.block) executions++;
    assert.match(result?.reason ?? "", /not admitted/);
  }
  assert.equal(executions, 0);
  assert.equal(h.confirms(), 0);
  assert.match(await h.command("autopilot", "review"), /No parked/);
});

test("selected read passes, a different eligible read is parked, protected and malformed reads are not", async (t) => {
  const h = setup(t);
  await h.command("autopilot", "on selected.txt");
  assert.equal(await h.read("selected.txt"), undefined);
  for (let n = 0; n < 2; n++) assert.match((await h.read("other.txt")).reason, /Parked/);
  for (const name of [".env", "auth.json", "credentials.json", "link.txt", "../outside.txt"])
    assert.doesNotMatch((await h.read(name)).reason, /Parked/);
  for (const input of [{ path: null }, { path: join(h.cwd, "other.txt"), limit: -1 }, { path: "selected.txt" }])
    assert.doesNotMatch((await h.call("piread", input)).reason, /Parked/);
  assert.match((await h.call("piread", { path: join(h.cwd, "selected.txt") }, { parentToolCallId: "parent" })).reason, /not admitted/);
  const review = await h.command("autopilot", "review");
  assert.match(review, /#1.*unselected.*2 attempts/);
  assert.doesNotMatch(review, /other\.txt|selected\.txt|credentials|link\.txt/);
  assert.equal(await h.read("selected.txt"), undefined);
});

test("permission status reflects the latest Autopilot block", async (t) => {
  const h = setup(t);
  await h.command("autopilot", "on selected.txt");
  await h.call("superbash", { command: "pwd" });
  assert.match(await h.command("permissions", ""), /Last block: Autopilot: tool is not admitted/);
  await h.read("other.txt");
  assert.match(await h.command("permissions", ""), /Last block: Autopilot: Parked/);
});

test("only explicit TUI opt-in; mutual exclusion, session cleanup, and no late admission", async (t) => {
  const h = setup(t);
  assert.match(await h.command("autopilot", ""), /OFF/);
  assert.match(await h.command("autopilot", "on selected.txt", { ...h.ctx, mode: "rpc" }), /interactive/);
  await h.command("yolo", "on");
  assert.match(await h.command("autopilot", "on selected.txt"), /yolo/);
  await h.command("yolo", "off");
  await h.command("autopilot", "on selected.txt");
  assert.match(await h.command("yolo", ""), /Autopilot/);
  assert.equal(yoloActive(), false);
  setYolo(true);
  assert.match((await h.read("selected.txt")).reason, /conflict/);
  setYolo(false);
  await h.read("other.txt");
  const inFlight = h.read("selected.txt");
  await h.invoke("session_shutdown");
  assert.match((await inFlight).reason, /state changed/);
  assert.match(await h.command("autopilot", "review"), /No parked/);
  assert.match(await h.command("autopilot", "status"), /OFF/);
  assert.equal(await h.read("other.txt"), undefined);
});

test("no reselection while armed; off preserves report and returns to ordinary gate", async (t) => {
  const h = setup(t);
  await h.command("autopilot", "on selected.txt");
  assert.match(await h.command("autopilot", "on other.txt"), /already ON/);
  assert.match((await h.read("other.txt")).reason, /Parked/);
  await h.command("autopilot", "off");
  assert.match(await h.command("autopilot", "review"), /unselected/);
  assert.equal(await h.read("other.txt"), undefined);
  assert.match(await h.command("autopilot", "review 2"), /Invalid review page/);
  assert.match(await h.command("autopilot", "on .env"), /not eligible/);
  assert.match(await h.command("autopilot", "status"), /OFF/);
  await h.command("autopilot", "on selected.txt");
  await h.read("other.txt");
  await h.invoke("session_start", { reason: "resume" });
  assert.match(await h.command("autopilot", "review"), /No parked/);
  assert.match(await h.command("autopilot", "status"), /OFF/);
});

test("selected reads still pass through ordinary read guards", async (t) => {
  const h = setup(t);
  await h.command("autopilot", "on selected.txt");
  const input = { path: join(h.cwd, "selected.txt"), offset: 1, limit: 1 };
  const event = { toolName: "piread", toolCallId: "read-coverage", input };
  assert.equal(await h.invoke("tool_call", event), undefined);
  await h.invoke("tool_result", { ...event, content: [{ type: "text", text: "fixture\n" }], isError: false });
  assert.match((await h.read("selected.txt")).reason, /re-read|already/i);
});

test("closed on replacement, hard links, and a changed workspace", async (t) => {
  const h = setup(t);
  await h.command("autopilot", "on selected.txt");
  const selected = join(h.cwd, "selected.txt");
  linkSync(selected, join(h.cwd, "hardlink.txt"));
  assert.match((await h.read("hardlink.txt")).reason, /not eligible/);
  assert.match((await h.read("selected.txt")).reason, /not eligible/);
  renameSync(selected, join(h.cwd, "moved.txt"));
  writeFileSync(selected, "replacement\n");
  assert.match((await h.read("selected.txt")).reason, /state changed/);
  const event = { toolName: "piread", toolCallId: "moved-workspace", input: { path: selected } };
  assert.match((await h.invoke("tool_call", event, { ...h.ctx, cwd: tmpdir() })).reason, /workspace changed/);
  assert.match(await h.command("autopilot", "review"), /No parked/);
});
