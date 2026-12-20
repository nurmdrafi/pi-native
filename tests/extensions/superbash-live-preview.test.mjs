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

test("completed commands show one receipt without changing captured output", () => {
  const render = (result, isError, expanded) => tool.renderResult(result, { isPartial: false, expanded }, theme, {
    state: {}, showImages: false, isError, durationMs: 2200, invalidate() {},
  }).render(80).join("\n");
  const success = { content: [{ type: "text", text: "Build complete" }] };
  assert.match(render(success, false, false), /Exit 0 · Took 2\.2s/);
  const failure = { content: [{ type: "text", text: "Build failed\n\nCommand exited with code 2" }] };
  const original = structuredClone(failure);
  for (const expanded of [false, true]) {
    const display = render(failure, true, expanded);
    assert.match(display, /Build failed/);
    assert.match(display, /Exit 2 · Took 2\.2s/);
    assert.doesNotMatch(display, /Command exited with code 2/);
  }
  assert.deepEqual(failure, original);
  assert.match(render({ content: [{ type: "text", text: "Permission denied" }] }, true, false), /Failed/);
});

test("quick successes stay quiet, but quick failures still show their exit code", () => {
  const render = (text, isError) => tool.renderResult({ content: [{ type: "text", text }] },
    { isPartial: false, expanded: false }, theme, {
      state: {}, showImages: false, isError, durationMs: 25, invalidate() {},
    }).render(40).join("\n");
  assert.match(render("Ready", false), /Ready/);
  assert.doesNotMatch(render("Ready", false), /Exit 0|Took/);
  assert.match(render("Bad config\n\nCommand exited with code 2", true), /Exit 2/);
  assert.doesNotMatch(render("Bad config\n\nCommand exited with code 2", true), /Took/);
});
