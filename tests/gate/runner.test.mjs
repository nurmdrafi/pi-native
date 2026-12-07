#!/usr/bin/env node
/**
 * Black-box fixture runner for the permission-gate extension.
 *
 * Cases live under tests/gate/cases — one module per rule key from
 * extensions/permission-gate/config.json (cases/rules/), plus multi-rule scenes
 * (cases/scenes/). Harness code (stub API, helpers, preambles) is in
 * tests/gate/harness. This file only runs the assembled list: expectation check,
 * block-reason diet cap, non-zero exit on failure. See tests/gate/README.md.
 */
// Cases assert rule behavior at canonical severities, not shipped policy:
// point the gate at the calibration fixture before anything imports it
// (static imports would load the gate with the tracked config first, so the
// case list is imported dynamically after the env is set).
process.env.PGATE_CONFIG = new URL("./fixtures/rules-calibrated.json", import.meta.url).pathname;
const { freshGate } = await import("./harness/helpers.mjs");
const { preambles } = await import("./harness/preambles.mjs");
const { cases } = await import("./cases/index.mjs");

let failed = 0;
for (const [name, expect, probe] of cases) {
  const pi = await (preambles[name] ?? (() => freshGate()))();
  const got = await probe(pi);
  const ok = (expect === "blocked") === got.blocked;
  if (!ok) failed++;
  if (got.blocked && got.reason) {
    // 2026-10-06 diet: prose reasons <= 220c; Anchor Guard may carry a <= 800c snippet.
    // 2026-12-07: the bracket enforce() appends on a warn escalation is harness-added, not
    // rule prose ("[3rd this session — warns block]", index.ts) — measured without it.
    const prose = got.reason.replace(/ \[(?:3rd|\d+th) this session — warns block\]$/, "");
    const cap = prose.startsWith("Anchor Guard") ? 800 : 220;
    if (prose.length > cap) {
      failed++;
      console.log(
        `FAIL  ${name}  (block reason ${prose.length}c exceeds ${cap}c diet cap)`,
      );
    }
  }
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}  (expected ${expect}, got ${got.blocked ? "blocked" : "pass"})`,
  );
}

console.log(
  failed === 0
    ? `\n${cases.length}/${cases.length} PASS`
    : `\n${failed}/${cases.length} FAILED`,
);
process.exit(failed === 0 ? 0 : 1);

