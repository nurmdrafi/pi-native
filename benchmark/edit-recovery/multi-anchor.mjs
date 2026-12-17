// Replay large atomic batches on synthetic files using registered native tools.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import registerEdit, { __resetDaemonForTest as resetEdit } from "../../extensions/piedit/index.ts";
import registerRead, { __resetDaemonForTest as resetRead } from "../../extensions/piread/index.ts";

const n = Number(process.argv[2] ?? 20);
assert.ok(Number.isInteger(n) && n >= 1 && n <= 200);
const dir = mkdtempSync(join(tmpdir(), "pi-multi-anchor-"));
const tools = new Map();
const pi = { on: () => () => {}, registerTool: t => tools.set(t.name, t) };
registerEdit(pi);
registerRead(pi);
const text = r => r.content.filter(c => c.type === "text").map(c => c.text).join("\n");
const bodyText = "value = current";
const intended = "BEGIN intended\n" + bodyText + "\nEND intended";
const other = "BEGIN unrelated\n" + bodyText + "\nEND unrelated";
const noise = Array.from({ length: 60 }, (_, i) => "// unrelated fixture " + i).join("\n");
const cases = [["duplicate-second", 11], ["stale-multiline", 13]];
let id = 0;

async function run(kind, batchSize, method) {
  const file = join(dir, "component.txt");
  const prefix = Array.from({ length: batchSize - 1 }, (_, i) => ({
    oldText: "KEY_" + i + " = before;",
    newText: "KEY_" + i + " = after;",
  }));
  // Most edits are valid. A rejected last edit must not apply any prefix edit.
  const original = [prefix.map(e => e.oldText).join("\n"), noise, other, noise, intended, noise, ""].join("\n");
  writeFileSync(file, original);
  const native = (tool, args) => tools.get(tool).execute(String(++id),
    { path: file, ...args }, undefined, undefined, { cwd: dir });
  const bad = { oldText: kind === "duplicate-second" ? bodyText : intended.replace("current", "stale"),
    newText: "would be incorrect" };
  let err;
  try { await native("piedit", { edits: [...prefix, bad] }); }
  catch (e) { err = String(e?.message ?? e); }
  assert.ok(err);
  assert.equal(readFileSync(file, "utf8"), original);
  let bytes = Buffer.byteLength(err);
  let calls = 1;
  const read = async args => {
    calls++;
    const out = text(await native("piread", args));
    bytes += Buffer.byteLength(out);
    return out;
  };
  const stale = /Start your reread at line (\d+) with limit (\d+)/.exec(err);
  const dup = /Match start lines: \[(\d+), (\d+)\]/.exec(err);
  assert.ok(kind === "duplicate-second" ? dup : stale, err);
  let observed;
  if (method === "literal-lookup") {
    const lines = (await read({ hits: "BEGIN intended" })).split("\n")
      .map(line => /^\d+:(.*)$/.exec(line)?.[1] ?? "").join("\n");
    observed = lines.includes(intended);
  } else {
    const windows = stale ? [{ offset: Number(stale[1]), limit: Number(stale[2]) }]
      : dup.slice(1).map(line => ({ offset: Number(line) - 1, limit: 5 }));
    for (const window of windows) {
      observed = (await read(window)).includes(intended);
      if (observed) break;
    }
  }
  assert.ok(observed, "retry must include the exact observed anchor");
  const valid = { oldText: intended, newText: intended.replace("current", "updated") };
  const result = await native("piedit", { edits: [...prefix, valid] });
  bytes += Buffer.byteLength(text(result));
  calls++;
  const expected = [...prefix, valid].reduce((b, edit) => b.replace(edit.oldText, edit.newText), original);
  assert.equal(readFileSync(file, "utf8"), expected);
  return { calls, bytes };
}

try {
  for (const [kind, batch] of cases) {
    const methods = ["line-hints", "literal-lookup"];
    const samples = new Map(methods.map(m => [m, []]));
    for (let i = 0; i < n; i++) {
      for (const m of i % 2 ? [...methods].reverse() : methods) {
        samples.get(m).push(await run(kind, batch, m));
      }
    }
    for (const [method, rows] of samples) {
      assert.ok(rows.every(row => row.calls === rows[0].calls && row.bytes === rows[0].bytes));
      console.log(JSON.stringify({ kind, batch, method, passed: rows.length, ...rows[0] }));
    }
  }
} finally {
  resetRead();
  resetEdit();
  rmSync(dir, { recursive: true, force: true });
}
