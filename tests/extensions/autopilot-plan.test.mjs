import test from "node:test";
import assert from "node:assert/strict";
import { parsePlan, createRun } from "../../extensions/permission-gate/autopilot-plan.ts";

const plan = {
  version: 1, goal: "Maintain fixture", steps: [
    { id: "one", objective: "Edit fixture", dependsOn: [], files: ["src/a.ts"], verify: ["fixture"] },
    { id: "two", objective: "Check dependent", dependsOn: ["one"], files: [], verify: ["fixture"] },
    { id: "three", objective: "Independent check", dependsOn: [], files: [], verify: ["fixture"] },
  ],
};
const markdown = (value) => `# Plan\n\n\`\`\`autopilot-plan\n${JSON.stringify(value)}\n\`\`\`\n`;
const parse = (value = plan) => parsePlan(markdown(value), new Set(["fixture"]));

test("validates a bounded, immutable plan with explicit scope and checks", () => {
  const result = parse();
  assert.equal(result.steps.length, 3);
  assert.notEqual(result.steps[0].files, plan.steps[0].files);
  for (const file of ["../x", "/tmp/x", "a/../b", ".env", "src//a", "src\\a"]) {
    const invalid = structuredClone(plan); invalid.steps[0].files = [file];
    assert.throws(() => parse(invalid));
  }
  for (const mutate of [
    (p) => { p.version = 2; },
    (p) => { p.steps[0].verify = []; },
    (p) => { p.steps[0].verify = ["unknown"]; },
    (p) => { delete p.steps[0].files; },
    (p) => { p.steps[1].id = "one"; },
    (p) => { p.steps[0].dependsOn = ["two"]; },
    (p) => { p.steps[0].dependsOn = ["missing"]; },
    (p) => { p.steps[0].objective = " "; },
    (p) => { p.steps[0].extra = true; },
  ]) { const invalid = structuredClone(plan); mutate(invalid); assert.throws(() => parse(invalid)); }
  assert.throws(() => parsePlan(markdown(plan) + markdown(plan), new Set(["fixture"])));
  assert.throws(() => parsePlan("# No envelope", new Set(["fixture"])));
});

test("a blocked dependency does not block independent work", () => {
  const run = createRun(parse(), 1000);
  assert.equal(run.startNext(1000).id, "one");
  run.block("one", "permission");
  assert.equal(run.startNext(1001).id, "three");
  run.verify("three", ["fixture"]);
  assert.equal(run.startNext(1002), undefined);
  assert.equal(run.status().state, "blocked");
  assert.deepEqual(run.status().steps.map((s) => s.state), ["blocked", "blocked", "verified"]);
});

test("verification requires exact checks and stale or duplicate transitions cannot advance", () => {
  const run = createRun(parse(), 0);
  assert.equal(run.startNext(0).id, "one");
  assert.throws(() => run.startNext(0));
  assert.throws(() => run.verify("one", []));
  assert.throws(() => run.verify("two", ["fixture"]));
  run.verify("one", ["fixture"]);
  assert.throws(() => run.verify("one", ["fixture"]));
  assert.equal(run.startNext(1).id, "two");
  run.stop("user");
  assert.throws(() => run.verify("two", ["fixture"]));
  assert.equal(run.status().state, "stopped");
});

test("deadline and continuation ceiling stop instead of claiming completion", () => {
  const expired = createRun(parse(), 0);
  assert.equal(expired.startNext(30 * 60 * 1000), undefined);
  assert.equal(expired.status().state, "stopped");
  const run = createRun(parse(), 0);
  for (let n = 0; n < 30; n++) assert.equal(run.continue(1), true);
  assert.equal(run.continue(1), false);
  assert.equal(run.status().state, "stopped");
});
