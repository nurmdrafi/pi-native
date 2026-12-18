import assert from "node:assert/strict";
import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import register from "../../extensions/superbash/index.ts";

const entry = new URL("../../extensions/superbash/index.ts", import.meta.url).href;
const sdk = dirname(findPackageJSON("@earendil-works/pi-coding-agent", entry));
const { initTheme, theme } = await import(pathToFileURL(join(sdk, "dist/modes/interactive/theme/theme.js")).href);
initTheme();
let tool;
register({ registerTool(definition) { tool = definition; }, on() {} });

const tempPath = "/var/folders/fixture/T/superbash-recovery-123-456.log";
const render = (result, expanded, isPartial = false) =>
  tool.renderResult(result, { expanded, isPartial }, theme, {
    state: {}, showImages: false, isError: false, invalidate() {},
  }).render(46).join("\n");

test("expanded and collapsed views hide the recovery path without mutating the result", () => {
  const result = {
    details: { fullOutputPath: tempPath },
    content: [{ type: "text", text: "Build failed\n[Full output: " + tempPath + "]\n\nCommand exited with code 1" }],
  };
  const original = structuredClone(result);
  for (const expanded of [false, true]) {
    const display = render(result, expanded);
    assert.match(display, /Build failed/);
    assert.match(display, /Full output saved/);
    assert.match(display, /Command exited with code 1/);
    assert.doesNotMatch(display, /var\/folders|superbash-recovery/);
  }
  assert.deepEqual(result, original);
});

test("legacy combined footer and partial results hide the path, ordinary output does not", () => {
  const legacy = "[Showing lines 1-2 of 3. Full output: " + tempPath + "]";
  const result = {
    content: [{ type: "text", text: "diagnostic\n\n" + legacy }],
    details: { fullOutputPath: tempPath, truncation: { truncated: true, truncatedBy: "lines", outputLines: 2, totalLines: 3 } },
  };
  for (const partial of [false, true]) {
    const display = render(result, true, partial);
    assert.match(display, /diagnostic/);
    assert.match(display, /Full output saved/);
    assert.doesNotMatch(display, /var\/folders|superbash-recovery/);
  }
  const untrusted = { content: [{ type: "text", text: "[Full output: /tmp/stdout.log]" }] };
  assert.match(render(untrusted, true), /\/tmp\/stdout\.log/);
});

test("a gate-capped shell result also keeps its path out of terminal output", () => {
  const result = {
    details: { fullOutputPath: tempPath },
    content: [{ type: "text", text: "… [output capped: use piread offset/limit. Full output: " + tempPath + "]" }],
  };
  assert.match(render(result, true), /Output capped. Full output saved/);
  assert.doesNotMatch(render(result, true), /var\/folders|superbash-recovery/);
});
