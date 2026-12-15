import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import type { ExtensionContext, ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { getCellDimensions, resetCapabilitiesCache, setCapabilities, setCellDimensions, type Component } from "@earendil-works/pi-tui";
import sharp from "sharp";
import { choosePet } from "./choose.ts";
import { clearPetCache } from "./sprites.ts";

for (const images of [null, "kitty"] as const) test(`chooser keeps ${images ?? "half-block"} preview above stable mouse rows`, { timeout: 5000 }, async (t) => {
  clearPetCache();
  const dimensions = getCellDimensions();
  setCapabilities({ images, trueColor: true, hyperlinks: true });
  setCellDimensions({ widthPx: 9, heightPx: 18 });
  t.after(() => { resetCapabilitiesCache(); setCellDimensions(dimensions); });
  const sheet = await sharp({ create: { width: 1536, height: 1872, channels: 4, background: "red" } }).webp().toBuffer();
  t.mock.method(globalThis, "fetch", async () => new Response(sheet));
  let view!: Component;
  const custom: ExtensionUIContext["custom"] = async (factory) => new Promise((resolve, reject) => {
    Promise.resolve(factory({ requestRender() {} } as never, { fg: (_: string, text: string) => text } as never, {} as never,
      (result) => { (view as Component & { dispose?(): void }).dispose?.(); resolve(result); }))
      .then((component) => { view = component; }, reject);
  });
  const ctx = { ui: { custom } } as ExtensionContext;
  const selected = choosePet(ctx, "Codex");
  await delay(0);
  const listTop = images ? 10 : 7;
  const render = () => view.render(40);
  const move = (y: number, width = 40) => view.handleMouse!({ type: "move", button: "none", x: 0, y, screenX: 0, screenY: y,
    width, height: 24, shift: false, alt: false, ctrl: false });
  view.handleInput!("\x1b[B");
  assert.match(render()[1], /Loading Dewey/);
  assert.match(render()[listTop], /Codex/);
  while (render()[1].includes("Loading")) await delay(10);
  assert.match(render()[1], images ? /^\x1b_G[^;]*\bc=17\b[^;]*\br=9\b/ : /[▀▄]/);
  assert.match(render()[listTop], /Codex/);
  assert.equal(move(3), undefined, "hovering over artwork should not select a pet");
  move(listTop + 2);
  assert.match(render()[1], /Loading Fireball/);
  move(listTop + 3);
  assert.match(render()[1], /Loading Rocky/);
  assert.match(view.render(11)[1], /Codex/, "omit artwork when it does not fit");
  move(8, 11);
  assert.match(render()[1], /Loading Null Signal/);
  view.handleInput!("\r");
  assert.equal(await selected, "Null Signal");

  const cancelled = choosePet(ctx, "Dewey");
  await delay(0);
  view.handleInput!("\x1b");
  assert.equal(await cancelled, undefined);
});
