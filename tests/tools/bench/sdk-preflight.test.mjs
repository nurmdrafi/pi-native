import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { requirePiSdk } from "./sdk-preflight.mjs";

test("missing SDK metadata leaves the existing directory untouched", (t) => {
  const root = mkdtempSync(join(tmpdir(), "sdk-preflight-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sdk = join(root, "sdk");
  mkdirSync(sdk);
  writeFileSync(join(sdk, "sentinel"), "preserve");
  assert.throws(() => requirePiSdk(sdk), /Pi SDK unavailable/);
  assert.equal(readFileSync(join(sdk, "sentinel"), "utf8"), "preserve");
  writeFileSync(join(sdk, "package.json"), "{}");
  assert.doesNotThrow(() => requirePiSdk(sdk));
});
