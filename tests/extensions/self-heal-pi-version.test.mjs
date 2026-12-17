import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { linkedPiVersion, runningPiVersion } from "../../extensions/self-heal/pi-version.ts";

test("reads version from the real launcher even when Pi hides package.json exports", t => {
  const root = mkdtempSync(join(tmpdir(), "pi-runtime-version-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pkg = join(root, "candidate");
  const dist = join(pkg, "dist", "bundle");
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(pkg, "package.json"), JSON.stringify({
    name: "@earendil-works/pi-coding-agent", version: "9.2.1", exports: { ".": "./dist/bundle/cli.js" },
  }));
  const cli = join(dist, "cli.js");
  writeFileSync(cli, "");
  const launcher = join(root, "pi");
  symlinkSync(cli, launcher);
  assert.equal(runningPiVersion(launcher), "9.2.1");
  assert.equal(runningPiVersion(join(root, "missing")), undefined);
  assert.match(linkedPiVersion(), /^\d+\.\d+\.\d+/);
});
