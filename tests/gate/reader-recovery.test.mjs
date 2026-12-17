import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

process.env.PGATE_CONFIG = new URL("./fixtures/rules-calibrated.json", import.meta.url).pathname;
process.env.PGATE_RE_READ_CONSUME = "error";
const { freshGate, piread } = await import("./harness/helpers.mjs");
const file = join(mkdtempSync(join(tmpdir(), "piread-recovery-")), "fixture.txt");
writeFileSync(file, "line\n".repeat(100));

test("certified duplicates give the next offset without asking for another known line", async () => {
  const pi = freshGate();
  assert.equal((await piread(pi, file, { offset: 11, limit: 5 }, { outputLines: 5 })).blocked, false);
  const result = await piread(pi, file, { offset: 13, limit: 2 });
  assert.equal(result.blocked, true);
  assert.match(result.reason, /lines 11–15.*already in context/);
  assert.match(result.reason, /Reuse the earlier result, or start at offset 16/);
});

test("same-batch duplicate tells the caller to wait instead of claiming context", async () => {
  const pi = freshGate();
  const call = (toolCallId) => pi.invoke("tool_call", {
    type: "tool_call", toolName: "piread", toolCallId, input: { path: file, offset: 11, limit: 5 },
  });
  assert.equal(await call("first"), undefined);
  const duplicate = await call("second");
  assert.equal(duplicate.block, true);
  assert.match(duplicate.reason, /pending read. Wait for its result/);
  assert.doesNotMatch(duplicate.reason, /already in context/);
});
