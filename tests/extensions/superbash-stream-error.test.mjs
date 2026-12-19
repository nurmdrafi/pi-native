import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import superbash, { __resetDaemonForTest } from "../../extensions/superbash/index.ts";

const binary = process.env.SUPERBASH_BIN || fileURLToPath(new URL("../../bin/superbash", import.meta.url));

test("a failing streamed update rejects the call without crashing the host", { skip: !existsSync(binary) }, async () => {
  let tool;
  superbash({ on() {}, registerTool(value) { tool = value; } });
  try {
    await assert.rejects(tool.execute("stream-error", { command: "printf first; sleep 0.2; printf second; sleep 1" },
      undefined, update => { if (update.content.length) throw new Error("UI unavailable"); }, { cwd: process.cwd() }),
    /output update failed.*Check command effects/);
    const result = await tool.execute("next", { command: "printf healthy" }, undefined, undefined, { cwd: process.cwd() });
    assert.match(result.content[0].text, /healthy/);
  } finally {
    __resetDaemonForTest();
  }
});
