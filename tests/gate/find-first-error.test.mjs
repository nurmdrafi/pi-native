import assert from "node:assert/strict";
import test from "node:test";

process.env.PGATE_CONFIG = new URL("./fixtures/rules-calibrated.json", import.meta.url).pathname;
process.env.PGATE_FIND_FIRST = "error";
const { freshGate, bash } = await import("./harness/helpers.mjs");

test("explicit error still blocks the first ordinary find call", async () => {
  const r = await bash(freshGate(), "find src -name '*.ts'");
  assert.equal(r.blocked, true);
  assert.match(r.reason, /^Search \(fd-first\):/);
});
