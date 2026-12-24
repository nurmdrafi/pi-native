import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readExtensionPolicy } from "../../extensions/shared/extension-settings.ts";
import { permissionGateEnabled } from "../../extensions/shared/permission-gate-setting.ts";
import { registerOnDemandExtensions } from "../../extensions/shared/on-demand-extensions.ts";

const names = ["pet", "superbash", "pidx", "chrome-devtools-mcp", "subagents", "handoff", "goal", "session-inspection", "operator-ui", "media-viewer", "self-heal", "tool-errors", "permission-gate"];
function fixture(t, settings) {
  const dir = mkdtempSync(join(tmpdir(), "pi-extension-policy-"));
  const previous = process.env.PI_CODING_AGENT_DIR;
  const previousPolicy = process.env.PI_NATIVE_EXTENSION_POLICY_DIR;
  delete process.env.PI_NATIVE_EXTENSION_POLICY_DIR;
  process.env.PI_CODING_AGENT_DIR = dir;
  writeFileSync(join(dir, "settings.json"), JSON.stringify(settings));
  t.after(() => {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
    if (previousPolicy === undefined) delete process.env.PI_NATIVE_EXTENSION_POLICY_DIR;
    else process.env.PI_NATIVE_EXTENSION_POLICY_DIR = previousPolicy;
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}
test("native selector precedence distinguishes discovery and hard opt-out", t => {
  const dir = fixture(t, { extensions: ["!extensions/**", "+extensions/pidx/index.ts", "-./extensions/pidx/index.ts", "+extensions/tool-errors/index.ts"] });
  const policy = readExtensionPolicy(dir);
  assert.equal(policy.discovered("media-viewer"), false);
  assert.equal(policy.disabled("media-viewer"), false, "manual opt-in remains possible");
  assert.equal(policy.discovered("pidx"), false, "negative wins over positive");
  assert.equal(policy.disabled("pidx"), true);
  assert.equal(policy.discovered("tool-errors"), true);
  assert.equal(policy.disabledPath(join(dir, "extensions/pidx/runtime.ts")), true);
  assert.equal(policy.disabledPath(join(dir, "extensions/pidx")), true);
  assert.equal(policy.disabledPath(join(dir, "other/pidx/index.ts")), false);
  assert.equal(permissionGateEnabled(dir), true, "discovery exclusion must not silently disable gate enforcement");
  writeFileSync(join(dir, "settings.json"), JSON.stringify({ extensions: ["-extensions/permission-gate/index.ts"] }));
  assert.equal(permissionGateEnabled(dir), false);
  writeFileSync(join(dir, "settings.json"), "{");
  assert.equal(permissionGateEnabled(dir), true, "invalid config must stay fail-closed");
});

test("explicit entrypoint loading cannot resurrect any globally disabled feature", async t => {
  fixture(t, { extensions: names.map(name => `-extensions/${name}/index.ts`) });
  const forbidden = new Proxy({}, { get: (_, key) => assert.fail(`disabled extension accessed API property ${String(key)}`) });
  for (const name of names) {
    const { default: factory } = await import(`../../extensions/${name}/index.ts`);
    await factory(forbidden);
  }
  for (const name of ["pidx", "chrome-devtools-mcp", "subagents"]) {
    const { default: factory } = await import(`../../extensions/${name}/runtime.ts`);
    await factory(forbidden);
  }
});

test("lazy commands and restored feature state honor hard opt-out", async t => {
  fixture(t, { extensions: ["-extensions/media-viewer/index.ts", "-extensions/tool-errors/index.ts"] });
  const commands = new Map(), events = new Map(), notices = [];
  const pi = {
    registerCommand: (name, command) => commands.set(name, command),
    on: (name, handler) => events.set(name, handler),
    getCommands: () => [], getAllTools: () => [], getActiveTools: () => [],
    registerTool: () => assert.fail("disabled media registered tools"),
  };
  const ctx = { hasUI: false, ui: { notify: message => notices.push(message) },
    sessionManager: { getBranch: () => [{ type: "custom", customType: "freehand-feature:media", data: { enabled: true } }] } };
  registerOnDemandExtensions(pi);
  await events.get("session_start")({}, ctx);
  assert.ok(!commands.has("media"));
  for (const name of ["media-viewer", "tool-errors"]) {
    await commands.get("extension").handler(`on ${name}`, ctx);
    assert.match(notices.at(-1), /disabled in settings.json/);
  }
});

test("alternate worker config cannot resurrect a globally disabled gate or feature", t => {
  const globalDir = fixture(t, { permissionGateEnabled: false, extensions: ["-extensions/pidx/index.ts"] });
  const childDir = mkdtempSync(join(tmpdir(), "pi-extension-child-"));
  process.env.PI_NATIVE_EXTENSION_POLICY_DIR = globalDir;
  t.after(() => {
    rmSync(childDir, { recursive: true, force: true });
  });
  writeFileSync(join(childDir, "settings.json"), JSON.stringify({ permissionGateEnabled: true, extensions: ["+extensions/pidx/index.ts"] }));
  const policy = readExtensionPolicy(childDir);
  assert.equal(policy.disabled("permission-gate"), true);
  assert.equal(policy.disabledPath(join(childDir, "extensions/pidx/runtime.ts")), true);
  assert.equal(policy.disabledPath(join(globalDir, "extensions/pidx/runtime.ts")), true);
  // A child config also cannot silently disable the originating enabled gate.
  writeFileSync(join(globalDir, "settings.json"), JSON.stringify({ permissionGateEnabled: true }));
  writeFileSync(join(childDir, "settings.json"), JSON.stringify({ permissionGateEnabled: false }));
  assert.equal(permissionGateEnabled(childDir), true);
});
