import assert from "node:assert/strict";
import test from "node:test";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { lazyCommands } from "./lazy-commands.ts";

test("menu is local; aliased commands share one lazy load and initialize once", async () => {
  const commands = new Map<string, Parameters<ExtensionAPI["registerCommand"]>[1]>();
  const starts: Array<(event: { type: "session_start"; reason: "startup" }) => unknown> = [];
  const used: string[] = [];
  let loads = 0;
  const api = {
    on: (event: string, cb: typeof starts[number]) => { if (event === "session_start") starts.push(cb); },
    registerCommand: (name: string, cmd: Parameters<ExtensionAPI["registerCommand"]>[1]) => commands.set(name, cmd),
    getCommands: () => [{ name: "existing" }],
  } as unknown as ExtensionAPI;
  lazyCommands({ pets: "Pets", alias: "Alias", existing: "Don't shadow" }, async () => {
      loads++;
      return { default: (pi) => {
        pi.on("session_start", (event) => { used.push(event.reason); });
        for (const name of ["pets", "alias"]) {
          pi.registerCommand(name, { description: name, handler: async (args) => { used.push(`${name}:${args}`); } });
        }
      } };
  })(api);
  assert.equal(commands.size, 0);
  starts[0]({ type: "session_start", reason: "startup" });
  assert.deepEqual([...commands.keys()], ["pets", "alias"]);
  assert.equal(loads, 0);
  const ctx = { ui: { notify: (msg: string) => assert.fail(msg) } } as unknown as ExtensionCommandContext;
  await commands.get("pets")!.handler("show", ctx);
  await commands.get("alias")!.handler("status", ctx);
  assert.equal(loads, 1);
  assert.deepEqual(used, ["reload", "pets:show", "alias:status"]);
});

test("the startup allowlist uses original extension paths and only superbash", async () => {
  const { readFileSync } = await import("node:fs");
  const settings = JSON.parse(readFileSync(new URL("../../settings.json", import.meta.url), "utf8"));
  assert.deepEqual(settings.extensions, ["-builtin:mcp", "-builtin:llama.cpp", "-builtin:codemode", "!extensions/**",
    ...["pet", "superbash", "pidx", "chrome-devtools-mcp", "subagents", "handoff", "goal", "session-inspection", "operator-ui"]
      .map(name => `+extensions/${name}/index.ts`)]);
  assert.deepEqual(settings.defaultTools, ["-read", "-write", "-edit", "-bash"]);
});
