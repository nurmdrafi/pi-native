import assert from "node:assert/strict";
import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import register from "../../extensions/superbash/index.ts";

const sdk = dirname(findPackageJSON("@earendil-works/pi-coding-agent", import.meta.url));
const { initTheme, theme } = await import(pathToFileURL(join(sdk, "dist/modes/interactive/theme/theme.js")).href);
initTheme();
let tool;
register({ registerTool(definition) { tool = definition; }, on() {} });

test("live previews coalesce updates and show the latest output on refresh", async () => {
  let component;
  let latest;
  let refreshes = 0;
  const context = {
    state: {}, showImages: false, isError: false,
    invalidate() { refreshes++; draw(true); },
  };
  function draw(isPartial, expanded = false) {
    component = tool.renderResult(latest, { isPartial, expanded }, theme, { ...context, lastComponent: component });
    return component.render(80).join("\n");
  }
  const output = (text) => ({ content: [{ type: "text", text }] });
  latest = output("first");
  assert.match(draw(true), /first/);
  latest = output("second");
  assert.match(draw(true), /first/);
  latest = output("latest");
  assert.match(draw(true), /first/);
  await new Promise((resolve) => setTimeout(resolve, 320));
  assert.equal(refreshes, 1);
  assert.match(component.render(80).join("\n"), /latest/);
  assert.match(latest.content[0].text, /latest/);
  draw(false);
});

test("final results and expansion bypass pending preview updates", async () => {
  let component;
  let refreshes = 0;
  const context = { state: {}, showImages: false, isError: false, invalidate() { refreshes++; } };
  const draw = (text, isPartial, expanded = false) => {
    component = tool.renderResult({ content: [{ type: "text", text }] }, { isPartial, expanded }, theme,
      { ...context, lastComponent: component });
    return component.render(80).join("\n");
  };
  draw("first", true);
  draw("queued", true);
  assert.match(draw("expanded", true, true), /expanded/);
  draw("queued again", true, true);
  assert.match(draw("final", false, true), /final/);
  await new Promise((resolve) => setTimeout(resolve, 320));
  assert.equal(refreshes, 0);
});
