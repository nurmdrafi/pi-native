// Deterministic local edit/recovery pilot; no provider, credentials, or live files.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEditTool, createGrepTool, createReadTool } from "@earendil-works/pi-coding-agent";
import registerPiedit, { __resetDaemonForTest } from "../../extensions/piedit/index.ts";

import registerPiread, { __resetDaemonForTest as resetReadDaemon } from "../../extensions/piread/index.ts";

const runs = Number(process.argv[2] ?? 30);
assert.ok(Number.isInteger(runs) && runs >= 1 && runs <= 200);
const directory = mkdtempSync(join(tmpdir(), "edit-recovery-bench-"));
try {
  const tools = new Map();
  const pi = { on: () => () => {}, registerTool: (tool) => tools.set(tool.name, tool) };
  registerPiedit(pi);
  registerPiread(pi);
  const builtin = createEditTool(directory);
  const native = tools.get("piedit");
  const grep = createGrepTool(directory);
  const hits = tools.get("piread");
  const arms = [
    ["builtin-read", builtin],
    ["native-lines", native],
    ["builtin-grep", builtin, grep],
    ["native-fused", native, hits],
  ];
  const read = createReadTool(directory);
  const filler = Array.from({ length: 45 }, (_, i) => `// line ${i}: ordinary text unrelated to the intended edit`).join("\n");
  const target = "BEGIN intended\nvalue = current\nEND intended";
  const unrelated = "BEGIN unrelated\nvalue = current\nEND unrelated";
  const body = `${filler}\n${target}\n${filler}\n${unrelated}\n${filler}\n`;
  const expected = body.replace(target, target.replace("current", "updated"));
  const cases = [
    ["exact", target],
    ["ambiguous-first", "value = current"],
    ["ambiguous-second", "value = current"],
    ["stale", target.replace("current", "stale")],
  ];
  const samples = new Map();
  let counter = 0;
  function resultText(result) {
    return result.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
  }
  async function run(arm, fixture) {
    const [name, tool, locate] = arm;
    const [test, oldText] = fixture;
    const initial = test === "ambiguous-second"
      ? `${filler}\n${unrelated}\n${filler}\n${target}\n${filler}\n`
      : body;
    const final = test === "ambiguous-second" ? initial.replace(target, target.replace("current", "updated")) : expected;
    const file = join(directory, name + ".txt");
    writeFileSync(file, initial);
    const start = performance.now();
    let calls = 1;
    let bytes = 0;
    const edit = (from, to) => tool.execute(String(++counter), {
      path: file, edits: [{ oldText: from, newText: to }],
    });
    if (test === "exact") {
      const response = await edit(oldText, oldText.replace("current", "updated"));
      bytes += Buffer.byteLength(resultText(response));
    } else {
      let error;
      try {
        await edit(oldText, "invalid ambiguous or stale edit");
      } catch (cause) {
        error = String(cause?.message ?? cause);
      }
      assert.ok(error, `${name}/${test}: must reject the initial edit`);
      assert.equal(readFileSync(file, "utf8"), initial, "a rejection must leave the file unchanged");
      bytes += Buffer.byteLength(error);
      const stale = /Start your reread at line (\d+)(?: with limit (\d+))?/.exec(error);
      const ambiguousLines = /Match start lines: \[([0-9, ]+)\]/.exec(error)?.[1];
      const candidates = stale ? [Number(stale[1])] : ambiguousLines?.split(",").map(Number);
      const windows = stale?.[2] ? [{ offset: Number(stale[1]), limit: Number(stale[2]) }]
        : candidates?.map((line) => ({ offset: Math.max(1, line - 2), limit: 7 })) ?? [{}];
      let corridor;
      if (locate) {
        // Both search policies know the same unique marker, but neither knows its line.
        const marker = "BEGIN intended";
        const options = locate === grep ? { pattern: marker, literal: true, context: 12 } : { hits: marker };
        const output = resultText(await locate.execute(String(++counter), { path: file, ...options }, undefined, undefined, { cwd: directory }));
        bytes += Buffer.byteLength(output);
        calls++;
        let first;
        const lines = new Map();
        for (const line of output.split("\n")) {
          const match = locate === grep
            ? /^(?:[^:]+?)(?:[:-])(\d+)[-:] (.*)$/.exec(line)
            : /^(\d+):(.*)$/.exec(line);
          if (!match) continue;
          const lineNumber = Number(match[1]);
          lines.set(lineNumber, match[2]);
          if (match[2] === marker) {
            assert.equal(first, undefined, "fixture marker must be unique");
            first = lineNumber;
          }
        }
        if (first !== undefined && lines.get(first + 1) === "value = current" && lines.get(first + 2) === "END intended")
          corridor = [first, first + 1, first + 2].map((n) => lines.get(n)).join("\n");
      } else {
        for (const range of windows) {
          const result = await read.execute(String(++counter), { path: file, ...range });
          const loaded = resultText(result);
          calls++;
          bytes += Buffer.byteLength(loaded);
          corridor = /BEGIN intended\nvalue = current\nEND intended/.exec(loaded)?.[0];
          if (corridor) break;
        }
      }
      assert.ok(corridor, `${name}/${test}: read must contain exact intended context`);
      bytes += Buffer.byteLength(resultText(await edit(corridor, corridor.replace("current", "updated"))));
      calls++;
    }
    const ms = performance.now() - start;
    assert.equal(readFileSync(file, "utf8"), final, `${name}/${test}: final file bytes`);
    return { ms, calls, bytes };
  }
  for (let i = -4; i < runs; i++) {
    for (const fixture of cases) {
      const shift = (i + 4) % arms.length;
      for (const arm of [...arms.slice(shift), ...arms.slice(0, shift)]) {
        const key = `${fixture[0]}/${arm[0]}`;
        const value = await run(arm, fixture);
        if (i >= 0) {
          if (!samples.has(key)) samples.set(key, []);
          samples.get(key).push(value);
        }
      }
    }
  }
  const percentile = (xs, ratio) => [...xs].sort((a,b) => a-b)[Math.ceil(xs.length * ratio) - 1];
  console.table([...samples].map(([arm, rows]) => ({
    arm, pass: rows.length,
    p50_ms: percentile(rows.map((r) => r.ms), .5).toFixed(3),
    p95_ms: percentile(rows.map((r) => r.ms), .95).toFixed(3),
    calls: percentile(rows.map((r) => r.calls), .5),
    output_bytes: percentile(rows.map((r) => r.bytes), .5),
  })));
} finally {
  resetReadDaemon();
  __resetDaemonForTest();
  rmSync(directory, { recursive: true, force: true });
}
