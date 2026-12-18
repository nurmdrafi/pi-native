#!/usr/bin/env node
/** SE2 fail-closed tier — the shipped severity.
 *
 * One week of sessions logged 107 reader-bypass warns and no behavior change:
 * the note taught nothing the model had not already learned, and a warn/off
 * toggle moved no number. SE2 now blocks like P1/P2/P3 do for the native
 * tools, and the reason names the piread call that replaces the command.
 *
 * Run: node --test tests/gate/reader-bypass-error.test.mjs
 * (env set BEFORE the import — the loader reads it at import time). */
process.env.PGATE_CONFIG = new URL("./fixtures/rules-calibrated.json", import.meta.url).pathname;
process.env.PGATE_READER_BYPASS = "error";

import { test } from "node:test";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Dynamic imports: ESM hoists static imports, so the env above would apply
// only after the gate (and its loader) had already read the config.
const { freshGate, bash } = await import("./harness/helpers.mjs");

const FILE = join(mkdtempSync(join(tmpdir(), "se2-error-")), "a.txt");
writeFileSync(FILE, "one\ntwo\nthree\nfour\nfive\n");

const readers = [
  ["cat", `cat ${FILE}`],
  ["head", `head -n 2 ${FILE}`],
  ["tail", `tail -n 2 ${FILE}`],
  ["tail wide bytes", `tail -c 400 ${FILE}`],
  ["head one byte", `head -c 1 ${FILE}`],
  ["sed -n", `sed -n '1,2p' ${FILE}`],
];

for (const [shape, command] of readers) {
  test(`${shape} as a file reader blocks with the piread fix`, async () => {
    const r = await bash(freshGate(), command);
    assert.equal(r.blocked, true, `${shape} must block at error`);
    assert.match(r.reason, /Reader-bypass/);
    assert.match(r.reason, /piread/, "the reason must name the replacement tool");
    assert.match(r.reason, /directly.*not (?:via )?superbash/);
    assert.ok(r.reason.length <= 220, "keep the recovery message within budget");
  });
}

test("a standalone literal head or sed view gets exact piread arguments", async () => {
  for (const [command, expected] of [
    [`head -n 2 ${FILE}`, { path: FILE, offset: 1, limit: 2 }],
    [`sed -n '2,3p' ${FILE}`, { path: FILE, offset: 2, limit: 2 }],
    [`cat ${FILE}`, { path: FILE }],
  ]) {
    const r = await bash(freshGate(), command);
    assert.equal(r.blocked, true);
    assert.ok(r.reason.includes(`piread ${JSON.stringify(expected)}`), r.reason);
  }
});

test("reader hygiene blocks a file-to-shell pipe before asking for destructive approval", async () => {
  const confirmations = [];
  const r = await bash(freshGate(), `cat ${FILE} | sh`, {
    hasUI: true,
    ui: { confirm: async (...args) => { confirmations.push(args); return true; } },
  });
  assert.equal(r.blocked, true);
  assert.match(r.reason, /^Hygiene \(Reader-bypass\)/);
  assert.deepEqual(confirmations, []);
});

test("a bounded source feeding a known filter gets exact read-only guidance", async () => {
  for (const filter of ["wc -l", "sort", "uniq -c"]) {
    const r = await bash(freshGate(), "sed -n '2,3p' " + FILE + " | " + filter);
    assert.equal(r.blocked, true);
    assert.ok(r.reason.includes("piread " + JSON.stringify({ path: FILE, offset: 2, limit: 2 })), r.reason);
    assert.match(r.reason, /does not run the downstream filter/);
    assert.ok(r.reason.length <= 220);
  }
});

test("byte windows and unknown pipelines do not suggest an exact replacement", async () => {
  for (const command of [
    "tail -c 400 " + FILE,
    "cat " + FILE + " | wc -l",
    "head -n 2 " + FILE + " | wc -l; echo not-a-simple-filter",
  ]) {
    const r = await bash(freshGate(), command);
    assert.equal(r.blocked, true);
    assert.doesNotMatch(r.reason, /piread \{/);
    assert.doesNotMatch(r.reason, /spill slice/);
    assert.match(r.reason, /does not run downstream filters/);
  }
});

test("a standalone literal developer message is not a reader invocation", async () => {
  const message = "Fixture documentation; cat example.txt";
  const command = `printf '%s\\n' '${message}'`;
  assert.equal(execFileSync("/bin/sh", ["-c", command], { encoding: "utf8" }), message + "\n");
  const r = await bash(freshGate(), command);
  assert.equal(r.blocked, false, r.reason);
});

test("a literal printf message does not exempt actual readers or compound commands", async () => {
  for (const command of [
    `printf '%s\\n' 'Fixture'; cat ${FILE}`,
    `printf '%s\\n' 'Fixture' && head -n 2 ${FILE}`,
    `printf '%s\\n' 'Fixture' | cat ${FILE}`,
    `printf '%s\\n' 'Fixture documentation; cat example.txt' | wc -l`,
  ]) {
    const r = await bash(freshGate(), command);
    assert.equal(r.blocked, true, command);
    assert.match(r.reason, /Reader-bypass/);
  }
});

const allowed = [
  ["a piped view", `printf 'x\\n' | head -1`],
  ["a piped sed filter", `printf 'x\\n' | sed -n '1,1p'`],
  ["a cat write", `printf 'x\\n' | cat > ${FILE}.out`],
  ["jq", `jq -r '.name' ${FILE}`],
  ["a concatenation write", `cat ${FILE} ${FILE} > ${FILE}.out`],
  ["an append write", `cat ${FILE} >> ${FILE}.out`],
  ["a sed extract write", `sed -n '1,2p' ${FILE} > ${FILE}.out`],
  ["the one-byte newline probe", `tail -c 1 ${FILE}`],
  ["the append-guard composite", `printf 'x' >> ${FILE}.out; tail -c 1 ${FILE}.out`],
];

for (const [shape, command] of allowed) {
  test(`${shape} is not a file read and passes`, async () => {
    const r = await bash(freshGate(), command);
    assert.equal(r.blocked, false, `${shape} must pass: ${r.reason ?? ""}`);
  });
}
