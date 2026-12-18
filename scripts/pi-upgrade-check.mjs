#!/usr/bin/env node
// Test an already staged Pi package without relinking the live harness.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { findPackageJSON } from "node:module";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const name = "@earendil-works/pi-coding-agent";
const usage = "Usage on macOS: node scripts/pi-upgrade-check.mjs [PATH_TO_STAGED_PI_CODING_AGENT_PACKAGE]";
if (process.argv[2] === "--help") { console.log(usage); process.exit(0); }
if (process.platform !== "darwin" || process.argv.length > 3 || process.argv[2]?.startsWith("-")) {
  console.error(usage);
  process.exit(2);
}

function link(source, destination) {
  mkdirSync(dirname(destination), { recursive: true });
  symlinkSync(source, destination);
}

let scratch;
try {
  const agent = realpathSync(resolve(process.argv[2] ?? join(root, "node_modules", name)));
  const manifest = join(agent, "package.json");
  const pkg = JSON.parse(readFileSync(manifest, "utf8"));
  assert.equal(pkg.name, name, "Expected a Pi coding-agent package directory.");
  assert.match(pkg.version ?? "", /^\d+\.\d+\.\d+(?:[-+.][\w.+-]+)?$/, "Candidate version is missing or invalid.");
  const cli = realpathSync(resolve(agent, pkg.bin?.pi ?? ""));
  assert.ok(cli.startsWith(agent + sep), "Candidate Pi launcher must belong to that package.");
  const related = new Map([["pi-coding-agent", agent]]);
  for (const member of ["pi-ai", "pi-schema", "pi-tui"]) {
    const mod = findPackageJSON("@earendil-works/" + member, pathToFileURL(manifest).href);
    assert.ok(mod, "Candidate is missing " + member + "; stage its dependencies first.");
    related.set(member, dirname(realpathSync(mod)));
  }

  scratch = mkdtempSync("/tmp/pi-upgrade-check-");
  const checkout = join(scratch, "harness");
  const home = join(scratch, "home");
  mkdirSync(home);
  // Copy only tracked harness inputs. No settings, credentials, sessions, or caches.
  const files = execFileSync("git", ["ls-files", "-z", "--",
    "extensions", "tests", "benchmark", "scripts", "tsconfig.json", "package.json"],
  { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
  for (const path of files) {
    const target = join(checkout, path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(root, path), target);
  }

  const srcModules = join(root, "node_modules");
  const modules = join(checkout, "node_modules");
  for (const dep of readdirSync(srcModules)) {
    if (dep === "@earendil-works" || dep.startsWith(".")) continue;
    link(join(srcModules, dep), join(modules, dep));
  }
  for (const [member, location] of related) link(location, join(modules, "@earendil-works", member));
  link(cli, join(modules, ".bin/pi"));
  for (const bin of ["piread", "piedit", "superbash", "piwrite"]) link(join(root, "bin", bin), join(checkout, "bin", bin));

  const env = {
    PATH: dirname(process.execPath) + ":/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin",
    HOME: home, TMPDIR: scratch, PI_CODING_AGENT_DIR: join(home, ".pi/agent"),
    PI_OFFLINE: "1", PI_SKIP_VERSION_CHECK: "1", GIT_CONFIG_NOSYSTEM: "1",
  };
  function run(label, args, timeout = 30_000) {
    const r = spawnSync(process.execPath, args, {
      cwd: checkout, env, encoding: "utf8", timeout, maxBuffer: 4 * 1024 * 1024,
    });
    if (r.status !== 0) {
      console.error("FAIL " + label + "\n" + (r.error?.message ?? "") + "\n" + (r.stdout ?? "").slice(-4500) + (r.stderr ?? "").slice(-4500));
      throw new Error("Upgrade preflight failed; do not switch this Pi version into use.");
    }
    console.log("PASS " + label);
    return r.stdout;
  }

  const version = run("candidate CLI starts", [join(modules, ".bin/pi"), "--version"]);
  assert.equal(version.trim(), pkg.version, "CLI and candidate package versions differ.");
  console.log("Pi " + pkg.version + " (" + process.platform + "/" + process.arch + ")");
  const workflows = JSON.parse(run("direct scripts and permission hooks against candidate CLI",
    ["benchmark/workflow-model-smoke.mjs", cli]));
  assert.equal(workflows.providerRequests, 0);
  assert.equal(workflows.unchangedRepositories, workflows.cases);
  assert.equal(workflows.denied, 1);
  run("TypeScript against candidate SDK", [join(modules, "typescript/bin/tsc"), "-p", "tsconfig.json", "--pretty", "false"]);
  for (const task of ["t1", "t2", "t3"]) {
    const result = JSON.parse(run("native read/edit/test and permission gate (" + task + ")", ["benchmark/cli-replay/pi-native.mjs", "bugfix/" + task]));
    assert.equal(result.grade.pass, true, "Synthetic task grader did not pass.");
  }
  run("shell budget, native writer rendering, browser mocks, and pet commands", ["--test",
    "tests/gate/final-tool-budget.test.mjs", "tests/extensions/piwrite-render-parity.test.mjs",
    "tests/extensions/browser-tool.test.mjs", "extensions/pet/widget.test.ts",
    "tests/extensions/self-heal-pi-version.test.mjs"]);
  run("active-context projection and handoff limits", ["--test",
    "tests/unit/handoff-context.test.mjs", "tests/unit/handoff-turn-limit.test.mjs",
    "tests/unit/session-inspection.test.mjs"]);
  console.log("PASS offline compatibility preflight. No live install was changed.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Upgrade preflight failed.");
  process.exitCode = 1;
} finally {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
}
