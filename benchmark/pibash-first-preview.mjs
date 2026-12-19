// Offline, controlled command-shaped logs. The suffix-only arm is not a competitor.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

const binary = resolve(process.argv[2] ?? "bin/superbash");
const cwd = mkdtempSync(join(tmpdir(), "pi-first-preview-"));
const bytes = text => Buffer.byteLength(text);
const cap = { bytes: 2048, lines: 40 };
const status = "\n\nCommand exited with code 1";
const fixtures = [
  ["typescript", "tsc --noEmit", ["src/filter.ts(17,8): error TS2322: Type 'number' is not assignable to type 'string'"]],
  ["node-tap", "npm test", ["not ok 37 - string normalization", "error: 'unexpected empty value'"]],
  ["cargo", "cargo check", ["error[E0308]: mismatched types", " --> src/main.rs:12:9"]],
  ["go", "go test ./...", ["--- FAIL: TestLocation (0.00s)", "    locate_test.go:18: expected location to match"]],
  ["pytest", "pytest -q", ["E   AssertionError: invalid state", "tests/test_flow.py:63: AssertionError"]],
  ["vite-resolve", "vite build", ['Could not resolve "./theme.css" from "src/app.ts"']],
  ["node-wrapper", "node build.mjs", ["src/filter.ts(17,8): error TS2322: Type 'number' is not assignable to type 'string'"]],
  ["warning-flood", "tsc --noEmit", ["src/filter.ts(17,8): error TS2322: Type 'number' is not assignable to type 'string'"], true],
];
const positions = [["early", 3], ["middle", 75], ["late", 148]];
const results = [];
const fakeBin = join(cwd, "bin");
const fixtureFile = join(cwd, "fixture.log");
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";

function suffixPreview(raw, receipt) {
  const lines = raw.trimEnd().split("\n");
  const tail = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const candidate = [lines[i], ...tail].join("\n") + receipt + status;
    if (candidate.split("\n").length > cap.lines || bytes(candidate) > cap.bytes) break;
    tail.unshift(lines[i]);
  }
  return tail.join("\n") + receipt + status;
}

try {
  mkdirSync(fakeBin);
  const replay = "#!/bin/sh\n/bin/cat " + quote(fixtureFile) + "\nexit 1\n";
  for (const name of ["tsc", "npm", "cargo", "go", "pytest", "vite", "node"]) {
    writeFileSync(join(fakeBin, name), replay, { mode: 0o700 });
  }
  for (const [fixture, command, diagnostic, warnings] of fixtures) {
    for (const [position, index] of positions) {
      const rows = Array.from({ length: 150 }, (_, i) => warnings
        ? "warning: legacy config option for module " + i
        : "prepared and checked workspace module " + i + " of 150");
      rows.splice(index, 0, ...diagnostic);
      const raw = rows.join("\n") + "\n";
      writeFileSync(fixtureFile, raw, { mode: 0o600 });
      const execution = spawnSync(binary, ["--cwd", cwd, "--timeout", "5", "--command", command], {
        cwd, env: { ...process.env, PATH: fakeBin + delimiter + "/usr/bin:/bin", TMPDIR: cwd, NO_COLOR: "1" },
        encoding: "utf8", timeout: 7_000,
      });
      assert.equal(execution.status, 0, execution.stderr || execution.error?.message);
      const result = JSON.parse(execution.stdout);
      assert.equal(result.ok, true);
      assert.equal(result.exit_code, 1);
      assert.ok(result.fullOutputPath, "expected full output recovery");
      assert.equal(readFileSync(result.fullOutputPath, "utf8"), raw);
      const receipt = "\n[Full output: " + result.fullOutputPath + "]";
      const preview = result.text + status;
      assert.equal(preview.split(receipt).length, 2);
      const suffix = suffixPreview(raw, receipt);
      for (const text of [preview, suffix]) {
        assert.ok(bytes(text) <= cap.bytes && text.split("\n").length <= cap.lines);
      }
      const hasDiagnosis = text => diagnostic.every(line => text.includes(line));
      results.push({
        fixture, position, native: hasDiagnosis(preview), suffix: hasDiagnosis(suffix),
        nativeBytes: bytes(preview), suffixBytes: bytes(suffix), rawBytes: bytes(raw),
        strategy: result.compression?.strategy,
      });
    }
  }
  const totals = {
    cases: results.length,
    nativeComplete: results.filter(row => row.native).length,
    suffixComplete: results.filter(row => row.suffix).length,
    rawVerified: results.length,
    maxNativeBytes: Math.max(...results.map(row => row.nativeBytes)),
  };
  console.log(JSON.stringify({ cap, totals, results }, null, 2));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
