/** validate-skill tests: the description gate. The model routes a skill from
 * its frontmatter description alone, so a description that says only what a
 * skill does never gets loaded on demand. Fixtures are built under the OS
 * temp dir and the validator is spawned as a CLI (it has no exports).
 * Run: node --test tests/tools/validate-skill.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const VALIDATOR = join(ROOT, "skills/skill-manager/scripts/validate-skill.mjs");

// Builds <root>/<name>/SKILL.md so name == directory (validator rule) and
// nothing else sits at the skill root.
function skill(name, description) {
  const root = mkdtempSync(join(tmpdir(), "vs-"));
  const dir = join(root, name);
  mkdirSync(dir);
  writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`);
  return dir;
}

const validate = (dir) => spawnSync(process.execPath, [VALIDATOR, dir], { encoding: "utf8" });

test("rejects a description that never says when to use the skill", () => {
  const r = validate(skill("demo", "Dead-code and unused-export cleanup via static analysis tools. Verifies tool output before deleting anything."));
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /demo: FAIL/);
  assert.match(r.stdout, /use when/);
});

test("accepts a single-line description with a use-when trigger", () => {
  const r = validate(skill("demo", "Dead-code and unused-export cleanup via static analysis tools. Use when a lint or build reports unused exports or dependencies."));
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /demo: PASS/);
});

test("accepts a folded (>) description with a trigger phrase", () => {
  const r = validate(skill("demo", ">\n  Write and optimize Rust code.\n  Triggers: 'rust', 'cargo', 'unsafe'."));
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /demo: PASS/);
});
