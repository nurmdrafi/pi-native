import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadProjectContextFiles } from "@earendil-works/pi-coding-agent";
import { contextInventory } from "../../../scripts/context-files.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "pi-context-inventory-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const agentDir = join(root, "agent");
  const project = join(root, "project");
  const cwd = join(project, "package", "src");
  mkdirSync(agentDir);
  mkdirSync(cwd, { recursive: true });
  return { root, agentDir, project, cwd };
}

test("reports global and scoped files in Pi order, honoring override and fallback", t => {
  const { root, agentDir, project, cwd } = fixture(t);
  const global = join(agentDir, "AGENTS.md");
  const override = join(project, "AGENTS.override.md");
  const branch = join(project, "package", "CLAUDE.md");
  const local = join(cwd, "AGENTS.md");
  writeFileSync(global, "global");
  writeFileSync(join(project, "AGENTS.md"), "ignored regular file");
  writeFileSync(override, "\uFEFFoverride");
  writeFileSync(branch, "fallback");
  writeFileSync(local, "local private fixture");
  const result = contextInventory({ cwd, agentDir });
  assert.deepEqual(result.files.filter(item => item.path.startsWith(root)).map(item => item.path),
    [global, override, branch, local]);
  assert.equal(result.files.find(item => item.path === override).loadedBytes, 8);
  assert.equal(result.totalLoadedBytes, result.files.reduce((sum, item) => sum + item.loadedBytes, 0));
  assert.doesNotMatch(JSON.stringify(result), /local private fixture/);
});

test("counts an agent directory that is also the workspace only once", t => {
  const { agentDir } = fixture(t);
  const file = join(agentDir, "AGENTS.md");
  writeFileSync(file, "single");
  const result = contextInventory({ cwd: agentDir, agentDir });
  assert.equal(result.files.filter(item => item.path === file).length, 1);
});

test("rejects a missing project instead of passing with only ancestor instructions", t => {
  const { cwd, agentDir } = fixture(t);
  assert.throws(() => contextInventory({ cwd: join(cwd, "missing"), agentDir }), /existing directories/);
});


test("global guidance batches independent calls and reuses unchanged evidence without requiring extensions", () => {
  const agentDir = fileURLToPath(new URL("../../../", import.meta.url));
  const global = loadProjectContextFiles({ cwd: agentDir, agentDir })
    .find(file => file.path === join(agentDir, "AGENTS.md"));
  assert.ok(global);
  assert.match(global.content, /Group independent reads\/searches\/checks in one model turn/);
  assert.match(global.content, /Serialize only when the next action depends on the result; retain evidence across turns/);
  assert.match(global.content, /Never skip requirements, approvals or checks/);
  assert.doesNotMatch(global.content, /Load one relevant manual skill|skill routing|backport\/cherry-pick.*git-backport/i);
});
