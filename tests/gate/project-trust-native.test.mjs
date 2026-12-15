import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { freshGate } from "./harness/stub.mjs";

/** Pin the shipped policy and native ownership. The actual startup matrix
 * is exercised by project-trust-managed.py against the managed host. */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("global settings ask Pi to resolve trust for unfamiliar projects", () => {
  const settings = JSON.parse(readFileSync(join(ROOT, "settings.json"), "utf8"));
  assert.equal(settings.defaultProjectTrust, "ask");
});

test("the permission-gate owns no project_trust handler — the native setting decides", async () => {
  const pi = freshGate();
  const answer = await pi.invoke("project_trust", { type: "project_trust", cwd: "/tmp/anywhere" }, {});
  assert.equal(answer, undefined);
});
