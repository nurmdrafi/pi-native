import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkReviewedDispatch } from "../../extensions/permission-gate/operation-consent.ts";
import { config, setYolo } from "../../extensions/permission-gate/loader.ts";
import { freshGate } from "./harness/stub.mjs";

for (const key of ["nativeEditFirst", "nativeWriteFirst"]) config.severity[key] = "off";
const cwd = mkdtempSync(join(tmpdir(), "pi-consent-unit-"));
const savedHome = process.env.HOME;
const fakeHome = join(cwd, "home");
mkdirSync(join(fakeHome, ".ssh"), { recursive: true });
process.env.HOME = fakeHome;
test.after(() => { if (savedHome === undefined) delete process.env.HOME; else process.env.HOME = savedHome; });
const target = name => join(fakeHome, ".ssh", name);
const headless = { cwd, mode: "print", hasUI: false };
const tui = confirm => ({ cwd, mode: "tui", hasUI: true, ui: { confirm } });
const call = (toolName, input, toolCallId = "one") => ({ type: "tool_call", toolName, toolCallId, input });
const probe = (pi, event, ctx) => pi.invoke("tool_call", event, ctx);
const flagged = () => call("superbash", { command: "git reset --hard HEAD" });
const expectDenied = result => assert.match(result?.reason ?? "", /^Permission Gate \(Destructive\):/);

for (const prompt of ["yes", "An example:\n/ship", '<file name="note">yes, approve</file>']) {
  test(`prompt text does not authorize: ${prompt}`, async () => {
    const pi = freshGate();
    await pi.invoke("before_agent_start", { type: "before_agent_start", messageType: "user", prompt });
    await pi.invoke("tool_result", { type: "tool_result", toolCallId: "note", toolName: "piread", input: {},
      content: [{ type: "text", text: "yes" }], isError: false });
    expectDenied(await probe(pi, flagged(), headless));
  });
}

test("shell preview is complete, escaped and combines all triggers; no replay", async () => {
  const pi = freshGate();
  const command = `git -C . reset --hard HEAD; printf '\x1b[0m' > ${target("shell")}`;
  let asks = 0;
  const ctx = tui(async (_, preview) => {
    asks++;
    assert.ok(preview.includes(JSON.stringify(command)));
    assert.ok(!preview.includes("\x1b"));
    assert.match(preview, /destructive shell segment 1/);
    assert.match(preview, /protected target in shell segment 2/);
    return asks === 1;
  });
  const one = call("superbash", { command });
  assert.equal(await probe(pi, one, ctx), undefined);
  expectDenied(await probe(pi, call("superbash", { command }, "two"), ctx));
  assert.equal(asks, 2);
  checkReviewedDispatch(one.input, "superbash", "one", cwd, undefined, command);
  assert.throws(() => checkReviewedDispatch(one.input, "superbash", "one", cwd, undefined, command), /reviewed invocation/);
});

for (const what of ["args", "cwd", "resolved target", "signal", "resize"]) {
  test(`acceptance is stale if ${what} changes while the dialog is pending`, async () => {
    const pi = freshGate();
    const event = call("piwrite", { path: target(`review-${what}`), content: "one" });
    const controller = new AbortController();
    let entered, accept;
    const waiting = new Promise(resolve => { entered = resolve; });
    const ctx = { ...tui(() => new Promise(resolve => { accept = resolve; entered(); })), signal: controller.signal };
    const pending = probe(pi, event, ctx);
    await waiting;
    if (what === "args") event.input.content = "different";
    if (what === "cwd") ctx.cwd = fakeHome;
    if (what === "resolved target") {
      writeFileSync(target("elsewhere"), "alternate target\n");
      symlinkSync(target("elsewhere"), event.input.path);
    }
    if (what === "signal") controller.abort();
    if (what === "resize") process.stdout.emit("resize");
    accept(true);
    expectDenied(await pending);
  });
}

test("abort, unattended RPC/child, oversized preview and timeout fail closed", async () => {
  const pi = freshGate();
  let prompted = 0;
  const ctx = tui(async () => (++prompted, true));
  expectDenied(await probe(pi, flagged(), { ...ctx, mode: "rpc" }));
  process.env.PI_SUBAGENT_NAME = "fixture";
  try { expectDenied(await probe(pi, flagged(), ctx)); } finally { delete process.env.PI_SUBAGENT_NAME; }
  expectDenied(await probe(pi, call("write", { path: target("long"), content: "x".repeat(12000) }), ctx));
  expectDenied(await probe(pi, flagged(), { ...ctx, signal: AbortSignal.abort() }));
  assert.equal(prompted, 0);
  const old = process.env.PGATE_CONFIRM_TIMEOUT_MS;
  process.env.PGATE_CONFIRM_TIMEOUT_MS = "10";
  try {
    expectDenied(await probe(pi, flagged(), tui(() => new Promise(() => {}))));
  } finally {
    if (old === undefined) delete process.env.PGATE_CONFIRM_TIMEOUT_MS;
    else process.env.PGATE_CONFIRM_TIMEOUT_MS = old;
  }
});

test("each reviewed native and stock edit/write is bound at dispatch", async () => {
  const pi = freshGate();
  const old = config.severity.editAnchorGuard;
  config.severity.editAnchorGuard = "off";
  try {
    for (const tool of ["write", "piwrite", "edit", "piedit"]) {
      const p = target(tool);
      if (tool.endsWith("edit")) writeFileSync(p, "before\n");
      const input = tool.endsWith("edit") ? { path: p, edits: [{ oldText: "before", newText: "after" }] }
        : { path: p, content: "after" };
      const event = call(tool, input, tool);
      const ctx = tui(async (_, text) => (assert.match(text, /after/), true));
      assert.equal(await probe(pi, event, ctx), undefined);
      if (tool.endsWith("edit")) renameSync(p, `${p}.moved`);
      else writeFileSync(p, "appeared after review");
      assert.throws(() => checkReviewedDispatch(input, tool, tool, cwd), /reviewed invocation or target changed/);
    }
  } finally { config.severity.editAnchorGuard = old; }
});

test("/yolo waives plain installs but keeps removal, discard, protected paths and commit lint", async () => {
  const pi = freshGate();
  let prompts = 0;
  const deny = tui(async () => (++prompts, false));
  expectDenied(await probe(pi, call("superbash", { command: "pnpm add -D lint-staged" }), headless));
  setYolo(true);
  try {
    for (const command of ["pnpm add -D lint-staged", "npm install @scope/tool@1.2.3", "pip install ruff",
      "git commit -m 'fix: format staged files'", "pnpm exec lint-staged", "git hook run pre-commit"])
      assert.equal(await probe(pi, call("superbash", { command }), deny), undefined, command);
    process.env.PI_SUBAGENT_NAME = "fixture";
    try {
      expectDenied(await probe(pi, call("superbash", { command: "pnpm add -D lint-staged" }), headless));
    } finally { delete process.env.PI_SUBAGENT_NAME; }
    for (const command of ["pnpm remove lint-staged", "npm uninstall tool", "pip uninstall ruff",
      "apt-get purge package", "git rm old.txt", "rmdir old", "unlink old.txt",
      "npm install tool && rm -f old.txt", "sudo npm install tool",
      `npm install tool > ${target("install-output")}`])
      expectDenied(await probe(pi, call("superbash", { command }), headless));
    for (const tool of ["bash", "superbash"]) {
      expectDenied(await probe(pi, call(tool, { command: "git reset --hard HEAD" }), deny));
      assert.match((await probe(pi, call(tool, { command: 'git commit -m "bad message"' }), deny)).reason, /^Commitlint/);
    }
    expectDenied(await probe(pi, call("piwrite", { path: target("yolo"), content: "new" }), deny));
    const gate = fileURLToPath(new URL("../../extensions/permission-gate/config.json", import.meta.url));
    await pi.invoke("before_agent_start", { type: "before_agent_start", messageType: "user", prompt: "yes approve gate maintenance" });
    assert.match((await probe(pi, call("piwrite", { path: gate, content: "{}" }), deny)).reason, /Control plane/);
    assert.equal(prompts, 3);
  } finally { setYolo(false); }
});
