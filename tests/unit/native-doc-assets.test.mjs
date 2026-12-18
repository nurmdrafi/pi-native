import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

for (const tool of ["superbash", "pidx", "piedit", "piread", "piwrite"]) {
  test(`${tool} links both native pipeline diagrams relative to its doc`, () => {
    const doc = new URL(`../../docs/native/${tool}.md`, import.meta.url);
    const text = readFileSync(doc, "utf8");
    const paths = [...text.matchAll(/(?:src|srcset)="([^"]+-pipeline-(?:dark|light)\.png)"/g)]
      .map((match) => match[1]);
    assert.equal(paths.length, 2);
    for (const mode of ["dark", "light"]) {
      const path = paths.find((value) => value.endsWith(`/${tool}-pipeline-${mode}.png`));
      assert.ok(path, `missing ${mode} diagram reference`);
      assert.ok(existsSync(new URL(path, doc)), `missing ${path}`);
    }
  });
}
