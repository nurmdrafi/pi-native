// No provider/session. Run with the local Pi package and the built native
// binaries; PI_READ_BIN / PI_EDIT_BIN can select isolated builds.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import registerRead, { __resetDaemonForTest as resetRead } from "../../extensions/piread/index.ts";
import registerEdit, { __resetDaemonForTest as resetEdit } from "../../extensions/piedit/index.ts";
import { cases, verifyCase } from "./competitor-fixtures.mjs";

const directory = mkdtempSync(join(tmpdir(), "edit-compare-"));
const path = join(directory, "fixture.txt");
const tools = new Map();
const pi = { on: () => () => {}, registerTool: (tool) => tools.set(tool.name, tool) };
registerRead(pi);
registerEdit(pi);
const runs = Number(process.argv[2] ?? 60);
assert.ok(Number.isInteger(runs) && runs >= 1 && runs <= 200);
let id = 0;
async function execute(tool, args) {
  try {
    const result = await tools.get(tool).execute(String(++id), { path, ...args }, undefined, undefined, { cwd: directory });
    return { ok: !result.isError, text: result.content.filter((c) => c.type === "text").map((c) => c.text).join("\n") };
  } catch (error) {
    return { ok: false, text: String(error?.message ?? error) };
  }
}
const disk = { write: (text) => writeFileSync(path, text), read: () => readFileSync(path) };
const adapter = {
  async read() {
    const result = await execute("piread", {});
    if (!result.ok) return result;
    const lines = result.text.split(/\r?\n/).filter((line) => line.startsWith("target = "));
    assert.equal(lines.length, 1, "target handle must come from exactly one observed line");
    return { ...result, handle: lines[0] };
  },
  async edit(handle, value) {
    assert.equal(typeof handle, "string");
    return execute("piedit", { edits: [{ oldText: handle, newText: `target = ${value}` }] });
  },
};
try {
  for (const fixture of cases) {
    const samples = [];
    for (let i = -5; i < runs; i++) {
      const sample = await verifyCase(fixture, disk, adapter);
      if (i >= 0) samples.push(sample);
    }
    const percentile = (key, ratio) => samples.map((row) => row[key]).sort((a, b) => a - b)[Math.ceil(runs * ratio) - 1];
    console.log(JSON.stringify({ arm: "pi-native", case: fixture.id, passes: runs,
      ...(fixture.allowDirectRecovery ? { direct_passes: samples.filter((row) => row.recoveredDirectly).length } : {}), calls: percentile("calls", .5),
      text_bytes_p50: percentile("textBytes", .5), p50_ms: percentile("elapsedMs", .5), p95_ms: percentile("elapsedMs", .95) }));
  }
} finally {
  resetRead();
  resetEdit();
  rmSync(directory, { recursive: true, force: true });
}
