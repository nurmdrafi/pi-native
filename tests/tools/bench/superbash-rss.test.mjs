import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTimeMaxRss } from "./superbash-rss.mjs";

test("parse macOS and GNU time maximum RSS in MiB", () => {
  assert.equal(parseTimeMaxRss("  104857600  maximum resident set size\n", "darwin"), 100);
  assert.equal(parseTimeMaxRss("\tMaximum resident set size (kbytes): 102400\n", "linux"), 100);
  assert.equal(parseTimeMaxRss("no memory measurement", "darwin"), undefined);
  assert.equal(parseTimeMaxRss("Maximum resident set size (kbytes): unknown", "linux"), undefined);
});
