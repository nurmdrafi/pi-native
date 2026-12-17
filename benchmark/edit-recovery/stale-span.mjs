// Provider-free A/B: bash benchmark/edit-recovery/stale-span.sh [runs]
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import registerEdit, { __resetDaemonForTest as resetEdit } from "../../extensions/piedit/index.ts";
import registerRead, { __resetDaemonForTest as resetRead } from "../../extensions/piread/index.ts";

const [before, after, iterations = "60"] = process.argv.slice(2);
const runs = Number(iterations);
assert.ok(before && after && Number.isInteger(runs) && runs > 0 && runs <= 200);
const directory = mkdtempSync(join(tmpdir(), "stale-span-"));
const tools = new Map();
const pi = { on: () => () => {}, registerTool: (tool) => tools.set(tool.name, tool) };
registerEdit(pi);
registerRead(pi);
const text = (result) => result.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
const filler = Array.from({ length: 50 }, (_, i) => `// unrelated line ${i}: use a bounded read rather than loading this context`).join("\n");
const sizes = [3, 9, 17];
let id = 0;

async function run(version, count) {
  const file = join(directory, "fixture.txt");
  const anchor = ["BEGIN unique", ...Array.from({ length: count - 2 }, (_, i) => `value_${i} = current`), "END unique"].join("\n");
  const original = `${filler}\n${anchor}\n${filler}\n`;
  const changed = anchor.replace("value_0 = current", "value_0 = updated");
  const stale = anchor.replace("value_0 = current", "value_0 = stale");
  writeFileSync(file, original);
  const call = (tool, args) => tools.get(tool).execute(`span-${++id}`, { path: file, ...args }, undefined, undefined, { cwd: directory });
  const t0 = performance.now();
  let error;
  try {
    await call("piedit", { edits: [{ oldText: stale, newText: changed }] });
  } catch (e) {
    error = String(e?.message ?? e);
  }
  assert.ok(error);
  assert.equal(readFileSync(file, "utf8"), original);
  const hint = /Start your reread at line (\d+)(?: with limit (\d+))?/.exec(error);
  assert.equal(Number(hint?.[1]), 51);
  assert.equal(hint[2] === undefined ? undefined : Number(hint[2]), version === "after" ? count : undefined);
  let calls = 2;
  const page = hint[2] ? { offset: Number(hint[1]), limit: Number(hint[2]) }
    : { offset: Number(hint[1]) - 2, limit: 7 }; // Previous pilot strategy.
  let output = text(await call("piread", page));
  let bytes = Buffer.byteLength(error) + Buffer.byteLength(output);
  // The former policy can retry with a wider read once it sees the end
  // anchor is missing. Give it the known anchor length, not an unfair full read.
  if (!output.includes(anchor)) {
    output = text(await call("piread", { offset: Number(hint[1]), limit: count }));
    bytes += Buffer.byteLength(output);
    calls++;
  }
  assert.ok(output.includes(anchor));
  const loaded = /BEGIN unique\n[\s\S]*?\nEND unique/.exec(output)?.[0];
  assert.equal(loaded, anchor);
  bytes += Buffer.byteLength(text(await call("piedit", { edits: [{ oldText: loaded, newText: changed }] })));
  const ms = performance.now() - t0;
  assert.equal(readFileSync(file, "utf8"), original.replace(anchor, changed));
  return { calls: calls + 1, bytes, ms };
}

const saved = process.env.PI_EDIT_BIN;
try {
  const rows = [];
  for (const [version, binary] of [["before", before], ["after", after]]) {
    process.env.PI_EDIT_BIN = binary;
    resetEdit();
    for (const count of sizes) {
      const samples = [];
      for (let i = -5; i < runs; i++) {
        const sample = await run(version, count);
        if (i >= 0) samples.push(sample);
      }
      const percentile = (xs, ratio) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * ratio) - 1];
      rows.push({ version, anchor_lines: count, passed: samples.length, calls: samples[0].calls, bytes: samples[0].bytes,
        p50_ms: percentile(samples.map((r) => r.ms), .5).toFixed(3), p95_ms: percentile(samples.map((r) => r.ms), .95).toFixed(3) });
    }
  }
  console.table(rows);
} finally {
  if (saved === undefined) delete process.env.PI_EDIT_BIN;
  else process.env.PI_EDIT_BIN = saved;
  resetEdit();
  resetRead();
  rmSync(directory, { recursive: true, force: true });
}
