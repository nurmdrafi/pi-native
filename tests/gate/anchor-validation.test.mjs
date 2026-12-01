import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, unlinkSync, rmdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { validateEditAnchors } from "../../extensions/permission-gate/rules/anchor-guard.ts";

async function withFixture(body, run) {
  const dir = mkdtempSync(join(tmpdir(), "anchor-validation-"));
  const path = join(dir, "fixture.txt");
  try {
    writeFileSync(path, body);
    return await run(path, dir);
  } finally {
    unlinkSync(path);
    rmdirSync(dir);
  }
}

function validatePath(path, oldText, cwd, coverage = {}) {
  return validateEditAnchors({ path, edits: [{ oldText, newText: "X" }] }, cwd, {
    spans: [{ start: 1, end: 1 }], ...coverage,
  });
}

function validate(body, oldText, coverage) {
  return withFixture(body, (path, dir) => validatePath(path, oldText, dir, coverage));
}

if (process.argv[2] === "--blank-child") {
  const result = await validatePath(process.argv[3], " ");
  assert.equal(result.block, true);
  assert.match(result.reason, /nonblank/);
} else {
  test("self-overlapping occurrences are not duplicates", async () => {
    assert.notEqual((await validate("aaaa\n", "aaa"))?.block, true);
  });
  test("exact anchors count fuzzy-equivalent duplicates", async () => {
    assert.match((await validate("'foo'\n‘foo’\n", "'foo'")).reason, /occurs 2×.*lines 1, 2/);
  });
  test("exact anchors use ECMAScript trailing whitespace rules for duplicates", async () => {
    assert.match((await validate("x\uFEFF\nx\n", "x\uFEFF")).reason, /occurs 2×/);
    assert.notEqual((await validate("x\u0085\nx\n", "x\u0085"))?.block, true);
  });
  test("real duplicates report the total and at most five lines", async () => {
    assert.match((await validate("x\n".repeat(6), "x")).reason, /occurs 6×.*\(lines 1, 2, 3, 4, 5\)/);
  });
  test("unique anchor outside certified coverage still blocks", async () => {
    assert.match((await validate("x\ny\n", "y")).reason, /Unread/);
  });
  test("absent blank anchor rejects without scanning an empty needle", () =>
    withFixture("x\n", (path) => {
      const child = spawnSync(process.execPath, ["--max-old-space-size=64", import.meta.filename, "--blank-child", path], {
        encoding: "utf8", timeout: 3000, env: { ...process.env, NODE_OPTIONS: "" },
      });
      assert.equal(child.status, 0, String(child.error ?? child.stderr));
    }));
  test("stale reread takes precedence over an absent blank anchor", async () => {
    const result = await validate("x\n", " ", { stat: { size: 0, mtimeMs: 0 } });
    assert.equal(result.stale, true);
    assert.match(result.reason, /Stale.*piread/);
  });
  test("exact blank anchors retain native UTF-16 counting", async () => {
    assert.match((await validate("😀 \n", " ")).reason, /occurs 2×/);
    assert.notEqual((await validate("a ", " "))?.block, true);
  });
}
