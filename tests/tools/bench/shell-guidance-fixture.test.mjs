import assert from "node:assert/strict";
import test from "node:test";
import { createShellGuidanceFixture, diagnostic, logPath } from "../../../benchmark/cli-replay/shell-guidance-fixture.mjs";

test("native reader reveals the diagnostic for the actual saved log", async () => {
  const fixture = createShellGuidanceFixture();
  try {
    assert.equal(fixture.reader.name, "piread");
    const miss = await fixture.execute("piread", { path: logPath, offset: 1, limit: 2 });
    assert.equal(miss.status, "diagnostic-not-visible");
    for (const input of [
      { path: logPath },
      { path: logPath, offset: 7, limit: 1 },
      { path: "./build.log", offset: 1, limit: 40 },
      { path: logPath, hits: "TS2322" },
    ]) {
      const r = await fixture.execute("piread", input);
      assert.equal(r.status, "diagnostic-visible");
      assert.ok(r.text.includes(diagnostic));
      assert.doesNotMatch(r.text, /pi-shell-guidance-fixture-/);
    }
  } finally { fixture.close(); }
});

test("fixture records failures without reading other paths or running commands", async () => {
  const fixture = createShellGuidanceFixture();
  try {
    assert.equal((await fixture.execute("pibash", { command: "npm run build" })).status, "command-not-run");
    assert.equal((await fixture.execute("piread", { path: "../build.log" })).status, "outside-fixture");
    assert.equal((await fixture.execute("piread", { path: logPath, offset: 0 })).status, "read-error");
    assert.equal((await fixture.execute("piread", { path: logPath, hits: "TS2322", limit: 2 })).status, "read-error");
    assert.equal((await fixture.execute("piread", { path: logPath, output: "extra" })).status, "invalid-read-parameters");
  } finally { fixture.close(); }
});
