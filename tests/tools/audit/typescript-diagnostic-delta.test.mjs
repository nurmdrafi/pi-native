import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { diagnosticDelta } from "../../../skills/typescript/scripts/diagnostic-delta.mjs";

function logs(t, a, b) {
  const dir = mkdtempSync(join(tmpdir(), "pi-ts-delta-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const before = join(dir, "before.log");
  const after = join(dir, "after.log");
  writeFileSync(before, a);
  writeFileSync(after, b);
  return [before, after];
}

test("compares changed multiplicities and ignores shifted lines, keeping output private", async t => {
  const [a,b] = logs(t, [
    "src/private.ts(1,2): error TS2322: private job",
    "src/private.ts(3,2): error TS2322: private job",
    "src/other.ts(2,1): error TS2345: old mismatch",
  ].join("\r\n"), [
    "src/private.ts(8,4): error TS2322: private job",
    "src/other.ts(5,1): error TS7006: new error",
  ].join("\n"));
  assert.deepEqual(await diagnosticDelta(a, 2, b, 2), {
    before: 3, after: 2, introduced: { TS7006: 1 }, resolved: { TS2322: 1, TS2345: 1 },
  });
});

test("accepts clean logs only with a successful status", async t => {
  const [a,b] = logs(t, "", "src/example.ts(1,2): error TS2322: mismatch");
  assert.deepEqual(await diagnosticDelta(a, 0, b, 2), {
    before: 0, after: 1, introduced: { TS2322: 1 }, resolved: {},
  });
  await assert.rejects(diagnosticDelta(a, 1, b, 2), /status does not match/);
  await assert.rejects(diagnosticDelta(a, 0, b, 0), /status does not match/);
});

test("rejects compiler setup failures instead of calling them source regressions", async t => {
  const [a,b] = logs(t, "", "error TS5112: existing project configuration");
  await assert.rejects(diagnosticDelta(a, 0, b, 1), /global compiler diagnostic/);
  await assert.rejects(diagnosticDelta(a, 256, b, 1), /invalid exit status/);
});

test("rejects clipped previews and interrupted checks", async t => {
  const [a,b] = logs(t, "", "src/example.ts(1,2): error TS2322: mismatch\n[... omitted 10 lines ...]");
  await assert.rejects(diagnosticDelta(a, 0, b, 2), /clipped log/);
  await assert.rejects(diagnosticDelta(a, 0, b, 124), /invalid exit status/);
});
