import assert from "node:assert/strict";
import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import register, { __resetDaemonForTest } from "../../extensions/superbash/index.ts";

const entry = new URL("../../extensions/superbash/index.ts", import.meta.url).href;
const sdk = dirname(findPackageJSON("@earendil-works/pi-coding-agent", entry));
const { initTheme, theme } = await import(pathToFileURL(join(sdk, "dist/modes/interactive/theme/theme.js")).href);
initTheme();
let tool;
register({ registerTool(definition) { tool = definition; }, on() {} });

const tempPath = "/var/folders/fixture/T/superbash-recovery-123-456.log";
const render = (result, expanded, isPartial = false, context = {}) =>
  tool.renderResult(result, { expanded, isPartial }, theme, {
    state: {}, showImages: false, isError: false, invalidate() {}, ...context,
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

const jobId = "56fffc7d-14e8-49a2-9b16-b8bded948f51";
const jobText = (text) => ({ content: [{ type: "text", text }] });

test("job rows hide transport IDs, instructions, and polling time without changing result data", () => {
  const args = { command: jobId, action: "status" };
  const result = jobText("Job " + jobId + ": running\nBuilding assets");
  const original = structuredClone(result);
  assert.match(tool.renderCall(args, theme).render(80).join("\n"), /job status/);
  assert.doesNotMatch(tool.renderCall(args, theme).render(80).join("\n"), new RegExp(jobId));
  for (const expanded of [true, false]) {
    const display = render(result, expanded, false, { args, durationMs: 2800 });
    assert.match(display, /Running in background/);
    assert.match(display, /Building assets/);
    assert.doesNotMatch(display, new RegExp(jobId + "|Took"));
  }
  assert.deepEqual(result, original);
  const cancel = { command: jobId, action: "cancel" };
  assert.match(tool.renderCall(cancel, theme).render(80).join("\n"), /cancel job/);
  assert.match(render(jobText("Job " + jobId + ": cancelled"), true, false, { args: cancel }), /Job cancelled/);
});

test("a dispatched job hides its initial handle hint but normal output and meaningful timing remain visible", () => {
  const handle = "Job " + jobId + ": running";
  const started = jobText(handle + ". Use action=status or cancel with command set to this job ID.");
  const display = render(started, true, false, { args: { command: "npm test", waitMs: 1000 }, durationMs: 1000 });
  assert.match(display, /Running in background/);
  assert.doesNotMatch(display, new RegExp(jobId + "|action=status|Took"));
  const ordinary = render(jobText(handle), true, false, { args: { command: "printf stdout" }, durationMs: 2200 });
  assert.match(ordinary, new RegExp(jobId));
  assert.match(ordinary, /Took 2\.2s/);
  assert.doesNotMatch(render(jobText("OK"), true, false, { durationMs: 20 }), /Took/);
});

test("collapsed background polls hide only a leading Node setup banner", () => {
  const args = { command: jobId, action: "status" };
  const banner = "Now using node v24.22.2 (npm v11.19.1)";
  const failure = "Type check failed";
  const result = jobText("Job " + jobId + ": running\n" + banner + "\n" + failure);
  const original = structuredClone(result);
  const collapsed = render(result, false, false, { args });
  assert.match(collapsed, /Running in background/);
  assert.match(collapsed, /Type check failed/);
  assert.doesNotMatch(collapsed, /Now using node/);
  assert.match(render(result, true, false, { args }), /Now using node/);
  assert.match(render(jobText(banner), false), /Now using node/);
  assert.deepEqual(result, original);
});

test("real jobs show the command and a stable per-poll elapsed time without changing the reply", async () => {
  try {
    const command = "sleep 0.35; printf 'fixture-ok'";
    const start = await tool.execute("run-fixture", { command, waitMs: 0 }, undefined, undefined, { cwd: process.cwd() });
    const id = /Job ([0-9a-f-]{36}): running/.exec(start.content[0].text)?.[1];
    assert.ok(id);
    const args = { command: id, action: "status" };
    const result = await tool.execute("poll-fixture", args, undefined, undefined, { cwd: process.cwd() });
    const original = structuredClone(result);
    const state = {};
    const display = render(result, false, false, { args, state });
    assert.match(display, /Running · \d+\.\ds/);
    assert.match(display, /\$ sleep 0\.35; printf 'fixture-ok'/);
    assert.match(display, /No output yet/);
    const complete = await tool.execute("poll-done", { ...args, waitMs: 1500 }, undefined, undefined, { cwd: process.cwd() });
    assert.match(render(complete, true, false, { args }), /Finished · \d+\.\ds/);
    assert.match(render(complete, true, false, { args }), /fixture-ok/);
    const normalize = text => text.split("\n").map(line => line.trimEnd()).join("\n").trim();
    assert.equal(normalize(render(result, true, false, { args, state })), normalize(display));
    assert.deepEqual(result, original);
  } finally {
    __resetDaemonForTest();
  }
});
