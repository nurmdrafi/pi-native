import assert from "node:assert/strict";
import test from "node:test";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { registerFeatures } from "./index.ts";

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
  registerFeatures(api, [{
    name: "pet",
    commands: { pets: "Pets", alias: "Alias", existing: "Don't shadow" },
    load: async () => {
      loads++;
      return { default: (pi) => {
        pi.on("session_start", (event) => { used.push(event.reason); });
        for (const name of ["pets", "alias"]) {
          pi.registerCommand(name, { description: name, handler: async (args) => { used.push(`${name}:${args}`); } });
        }
      } };
    },
  }]);
  assert.equal(commands.size, 0);
  starts[0]({ type: "session_start", reason: "startup" });
  assert.deepEqual([...commands.keys()], ["pets", "alias", "features"]);
  assert.equal(loads, 0);
  const ctx = { ui: { notify: (msg: string) => assert.fail(msg) } } as unknown as ExtensionCommandContext;
  await commands.get("pets")!.handler("show", ctx);
  await commands.get("alias")!.handler("status", ctx);
  assert.equal(loads, 1);
  assert.deepEqual(used, ["reload", "pets:show", "alias:status"]);
});

test("Pi's discovery manifest matches the named startup allowlist", async () => {
  const { readFileSync } = await import("node:fs");
  const { features } = await import("./index.ts");
  const manifest = JSON.parse(readFileSync(new URL("../on-demand/package.json", import.meta.url), "utf8"));
  const settings = JSON.parse(readFileSync(new URL("../../settings.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.pi.extensions, [...features.map(({ name }) => `./${name}/index.ts`), "./catalog/index.ts"]);
  assert.deepEqual(settings.extensions, ["-builtin:mcp", "!extensions/**", ...manifest.pi.extensions.map((path: string) => `+extensions/on-demand/${path.slice(2)}`)]);
  assert.deepEqual(settings.defaultTools, ["bash"]);
});
