import { after, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "gate-block-recovery-"));
const audit = fileURLToPath(new URL("./block-recovery.mjs", import.meta.url));
after(() => rmSync(root, { recursive: true, force: true }));

it("counts current gate families and ignores non-error notes", () => {
  const records = [
    { role: "assistant", content: [{ type: "toolCall", id: "tc" }] },
    {
      role: "toolResult",
      toolCallId: "tc",
      isError: true,
      content: [{ type: "text", text: "Toolchain (pnpm): use pnpm exec." }],
    },
    { role: "assistant", content: [{ type: "toolCall", id: "locate" }] },
    {
      role: "toolResult",
      toolCallId: "locate",
      isError: true,
      content: [{ type: "text", text: "Locate-first: search before reading." }],
    },
    { role: "assistant", content: [{ type: "toolCall", id: "recovered" }] },
    {
      role: "toolResult",
      toolCallId: "recovered",
      isError: false,
      content: [{ type: "text", text: "Token Economy (Re-read): advisory note." }],
    },
    {
      role: "toolResult",
      isError: true,
      content: [{ type: "text", text: "Error: mentions Permission Gate but is not one." }],
    },
  ].map((message, id) => JSON.stringify({ id: String(id), message }));
  writeFileSync(join(root, "fixture.jsonl"), `${records.join("\n")}\n`);

  const result = spawnSync(process.execPath, [audit, root], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /blocks=2\b/);
  assert.match(result.stdout, /one-shot-recovery=1 \(50%\)/);
  assert.match(result.stdout, /Toolchain=1/);
  assert.match(result.stdout, /Locate-first=1/);
  assert.doesNotMatch(result.stdout, /Token Economy/);
  assert.match(result.stdout, /ADVISORY: 2 blocks; at least 10/);
  assert.doesNotMatch(result.stdout, /^OK:/m);
  assert.doesNotMatch(result.stdout, /By family/);
  const report = spawnSync(process.execPath, [audit, "--by-family", root], { encoding: "utf8" });
  assert.equal(report.status, 0, report.stderr);
  assert.match(report.stdout, /Toolchain \(pnpm\): recovered=0\/1  reblocked=0  no-next-batch=0  other-failure=1/);
  assert.match(report.stdout, /Locate-first: recovered=1\/1  reblocked=0  no-next-batch=0  other-failure=0/);
});

it("keeps the standalone threshold strict without treating history as a causal regression", () => {
  const message = { role: "toolResult", isError: true, content: [
    { type: "text", text: "Anchor Guard: stale edit anchor." },
  ] };
  writeFileSync(join(root, "fixture.jsonl"), (JSON.stringify({ message }) + "\n").repeat(10));
  const strict = spawnSync(process.execPath, [audit, root], { encoding: "utf8" });
  const advisory = spawnSync(process.execPath, [audit, "--advisory", root], { encoding: "utf8" });
  assert.equal(strict.status, 1);
  assert.equal(advisory.status, 0, advisory.stderr);
  assert.match(strict.stdout, /^FAIL: historical one-shot recovery below 85% \(0\/10\)/m);
  assert.match(advisory.stdout, /^ADVISORY: historical one-shot recovery below 85% \(0\/10\)/m);
  assert.doesNotMatch(advisory.stdout, /degraded|^FAIL:/m);
});

it("does not treat a missing sessions directory as advisory", () => {
  const result = spawnSync(process.execPath, [audit, "--advisory", join(root, "missing")], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no sessions dir/);
});

it("scopes blocks by their timestamp, retaining the later tool batch for scoring", () => {
  const block = (id) => ({ role: "toolResult", toolCallId: id, isError: true,
    content: [{ type: "text", text: "Anchor Guard: stale edit anchor." }] });
  const cutoff = "2026-12-17T05:00:00Z";
  const rows = [
    { timestamp: "2026-12-17T04:59:59Z", message: block("before") },
    { message: block("undated") },
    { timestamp: cutoff, message: block("after") },
    { timestamp: cutoff, message: { role: "assistant", content: [{ type: "toolCall", id: "retry" }] } },
    { timestamp: cutoff, message: { role: "toolResult", toolCallId: "retry", isError: false } },
  ];
  writeFileSync(join(root, "fixture.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const recent = spawnSync(process.execPath, [audit, "--since", cutoff, root], { encoding: "utf8" });
  assert.equal(recent.status, 0, recent.stderr);
  assert.match(recent.stdout, /blocks=1  one-shot-recovery=1 \(100%\)/);
  const invalid = spawnSync(process.execPath, [audit, "--since", "2026-12-17T05:00:00", root], { encoding: "utf8" });
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /timezone/);
});
