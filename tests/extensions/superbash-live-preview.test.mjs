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

test("each native update, expansion, and final result renders immediately", () => {
  let component;
  const state = {};
  const draw = (text, isPartial, expanded = false) => {
    const result = { content: [{ type: "text", text }] };
    component = tool.renderResult(result, { isPartial, expanded }, theme, {
      state, showImages: false, isError: false, invalidate() {}, lastComponent: component,
    });
    assert.equal(result.content[0].text, text);
    return component.render(80).join("\n");
  };
  assert.match(draw("Checking types", true), /Checking types/);
  assert.match(draw("Checking types\nRunning tests", true), /Running tests/);
  assert.match(draw("Checking types\nRunning tests\nAssertion failed", true), /Assertion failed/);
  assert.match(draw("Expanded output", true, true), /Expanded output/);
  assert.match(draw("Final result", false), /Final result/);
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
