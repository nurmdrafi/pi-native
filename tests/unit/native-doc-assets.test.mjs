import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

for (const [tool, illustration] of [
  ["superbash", "superbash-execution"],
  ["pidx", "pidx-indexing"],
]) {
  test(`${tool} links its current diagram relative to its guide`, () => {
    const doc = new URL(`../../docs/native/${tool}.md`, import.meta.url);
    const path = `../assets/architecture/${illustration}.svg`;
    assert.ok(readFileSync(doc, "utf8").includes(`](${path})`));
    assert.match(readFileSync(new URL(path, doc), "utf8"), /<svg\b[^>]*\bviewBox=/);
  });
}

test("retired tool guides do not leave published diagrams behind", () => {
  const docs = new URL("../../docs/", import.meta.url);
  for (const tool of ["piedit", "piread", "piwrite"]) {
    assert.ok(!existsSync(new URL(`native/${tool}.md`, docs)));
    for (const suffix of ["-dark.png", "-light.png", ".html", ".workflow.json"]) {
      assert.ok(!existsSync(new URL(`assets/diagrams/${tool}-pipeline${suffix}`, docs)));
    }
  }
});
