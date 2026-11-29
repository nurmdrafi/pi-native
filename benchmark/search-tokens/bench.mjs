#!/usr/bin/env node
/**
 * bench.mjs — search-tokens arm.
 *
 * Objective: measure, per real search task, how many bytes/lines of tool output
 * reach the model through the native path (pibash's 40-line / 2 KiB budget,
 * piread's window, pidx's extract pointer) against the same need answered by the
 * uncapped default command, both raw and under the legacy built-in limits (last
 * 2000 lines / 50 KiB). No LLM involved: these are context bytes, and the token
 * column is the chars/4 estimate the pibash binary itself reports
 * (rust-tools/pibash/src/compress.rs, token_estimate).
 *
 * Usage: node benchmark/search-tokens/bench.mjs [--selftest] [--tag <tag>] [--repo <path>]
 * Output: benchmark/search-tokens/results/results-<date>[-<tag>].ndjson (append)
 *         benchmark/search-tokens/results/summary-<date>[-<tag>].md (overwrite)
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const REPO = arg("--repo") || spawnSync("git", ["-C", HERE, "rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();
const TAG = arg("--tag");
const DATE = new Date().toISOString().slice(0, 10);
const RESULTS = join(HERE, "results");
const SUFFIX = TAG ? `${DATE}-${TAG}` : DATE;

const LEGACY_LINES = 2000;
const LEGACY_BYTES = 50 * 1024;
const NATIVE_LINES = 40;
const NATIVE_BYTES = 2048;

const bytes = (s) => Buffer.byteLength(s, "utf8");
const countLines = (s) => (s.length === 0 ? 0 : s.split("\n").length - (s.endsWith("\n") ? 1 : 0));
const tokens = (s) => Math.ceil(Array.from(s).length / 4);

/** The pre-native built-in truncation: keep the last 2000 lines, then the last 50 KiB. */
function legacyCap(text) {
  let out = text;
  const ls = out.split("\n");
  if (ls.length > LEGACY_LINES) out = ls.slice(-LEGACY_LINES).join("\n");
  if (bytes(out) > LEGACY_BYTES) {
    const buf = Buffer.from(out, "utf8");
    let start = buf.length - LEGACY_BYTES;
    while (start < buf.length && (buf[start] & 0xc0) === 0x80) start++; // land on a UTF-8 boundary
    out = buf.subarray(start).toString("utf8");
  }
  return out;
}

const ENV = { ...process.env, PATH: `${join(REPO, "bin")}${process.env.PATH ? `:${process.env.PATH}` : ""}` };
const run = (file, args, extra = {}) =>
  spawnSync(file, args, { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 28, env: ENV, ...extra });

function runPibash(cmd) {
  const r = run(join(REPO, "bin", "pibash"), ["--command", cmd]);
  const env = JSON.parse(r.stdout);
  const text = env.text ?? "";
  const t = env.truncation;
  const c = env.compression;
  return {
    tool: "pibash",
    delivered: text,
    deliveredBytes: bytes(text),
    deliveredLines: t ? t.outputLines : countLines(text),
    tokens: env.token_estimate ?? tokens(text),
    inputBytes: t ? t.totalBytes : null,
    inputLines: t ? t.totalLines : null,
    inputChars: c ? c.originalChars : Array.from(text).length,
    capped: Boolean((t && t.truncated) || (c && c.omittedChars > 0)),
  };
}

function runPiread(path, offset, limit) {
  const r = run(join(REPO, "bin", "piread"), ["--path", path, "--offset", String(offset), "--limit", String(limit)]);
  const env = JSON.parse(r.stdout);
  const text = env.content ?? "";
  return {
    tool: "piread",
    delivered: text,
    deliveredBytes: bytes(text),
    deliveredLines: countLines(text),
    tokens: tokens(text),
    inputBytes: env.totalBytes ?? bytes(text),
    inputLines: null,
    capped: false,
  };
}

/** pidx: the pointer is all that enters context; the answer is then a targeted rg over the extract file. */
function runPidx(max, term) {
  const dir = mkdtempSync(join(tmpdir(), "search-tokens-"));
  try {
    const extract = join(dir, "extracts.jsonl");
    const r = run(join(REPO, "bin", "pidx"), ["--out", extract, "--state", join(dir, "state.bin"), "--max", String(max)]);
    const q = run("rg", ["-c", "-i", term, extract]);
    const text = r.stdout + r.stderr + q.stdout; // the pointer line is written to stderr
    return {
      tool: "pidx",
      delivered: text,
      deliveredBytes: bytes(text),
      deliveredLines: countLines(text),
      tokens: tokens(text),
      inputBytes: statSync(extract).size,
      inputLines: null,
      capped: false,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runNaive(cmd) {
  const r = run("bash", ["-c", cmd]);
  if (r.error && r.error.code === "ENOBUFS") {
    const wc = run("bash", ["-c", `(${cmd}) | wc -c`]);
    return { cmd, rawBytes: Number(wc.stdout.trim()), rawLines: null, legacyBytes: LEGACY_BYTES, legacyLines: null, overflow: true };
  }
  const raw = r.stdout;
  const legacy = legacyCap(raw);
  return {
    cmd,
    rawBytes: bytes(raw),
    rawLines: countLines(raw),
    legacyBytes: bytes(legacy),
    legacyLines: countLines(legacy),
    overflow: false,
    exit: r.status,
  };
}

const TASKS = [
  { id: "locate-definition", need: "Where is read_text_compacted defined?",
    native: { tool: "pibash", cmd: "rg -n 'fn read_text_compacted' rust-tools" },
    naive: "grep -rn 'read_text_compacted' --include='*.rs' rust-tools" },
  { id: "callers-ts", need: "Who calls checkBudgetExceeded?",
    native: { tool: "pibash", cmd: "rg -n '\\bcheckBudgetExceeded\\s*\\(' extensions tests" },
    naive: "grep -rn 'checkBudgetExceeded' extensions tests" },
  { id: "window-read", need: "Show read_text_compacted's body (pipeline.rs:59)",
    native: { tool: "piread", path: "rust-tools/piread/src/pipeline.rs", offset: 59, limit: 40 },
    naive: "cat rust-tools/piread/src/pipeline.rs" },
  { id: "many-hits", need: "List every import line under extensions/",
    native: { tool: "pibash", cmd: "rg -n '^import ' extensions" },
    naive: "grep -rn '^import ' extensions" },
  { id: "inventory", need: "List every TypeScript file in the repo",
    native: { tool: "pibash", cmd: "fd -e ts ." },
    naive: "find . -name '*.ts' -type f" },
  { id: "line-counts", need: "Line count of every tracked file",
    native: { tool: "pibash", cmd: "git ls-files | xargs wc -l" },
    naive: "git ls-files | xargs wc -l" },
  { id: "history-search", need: "Which session logs mention gortex?",
    native: { tool: "pidx", max: 20, term: "gortex" },
    naive: "grep -rh -m 1 -i gortex \"$HOME/.pi/agent/sessions\" --include='*.jsonl'" },
];

function runTask(task) {
  const n = task.native;
  const native = n.tool === "pibash" ? runPibash(n.cmd) : n.tool === "piread" ? runPiread(n.path, n.offset, n.limit) : runPidx(n.max, n.term);
  const naive = runNaive(task.naive);
  // Same need, same command, no harness budget: isolates the cap from the tool choice.
  const uncapped = n.tool === "pibash" ? runNaive(n.cmd) : null;
  const { delivered, ...nativeMetrics } = native;
  return {
    id: task.id, need: task.need, date: DATE, tag: TAG ?? null,
    native: nativeMetrics,
    uncapped: uncapped && { rawBytes: uncapped.rawBytes, rawLines: uncapped.rawLines, legacyBytes: uncapped.legacyBytes },
    naive: { ...naive, legacyTokens: Math.ceil(naive.legacyBytes / 4), rawTokens: Math.ceil(naive.rawBytes / 4) },
    reduction: {
      vsRaw: native.deliveredBytes ? Number((naive.rawBytes / native.deliveredBytes).toFixed(1)) : null,
      vsLegacy: native.deliveredBytes ? Number((naive.legacyBytes / native.deliveredBytes).toFixed(1)) : null,
    },
  };
}

function selftest() {
  const fails = [];
  const eq = (name, a, b) => { if (a !== b) fails.push(`${name}: got ${a}, want ${b}`); };
  eq("countLines empty", countLines(""), 0);
  eq("countLines trailing nl", countLines("a\nb\n"), 2);
  eq("countLines no trailing nl", countLines("a\nb"), 2);
  eq("tokens chars/4 ceil", tokens("abcde"), 2);
  const capped = legacyCap("x\n".repeat(5000));
  if (countLines(capped) > LEGACY_LINES) fails.push("legacyCap lines over limit");
  if (bytes(capped) > LEGACY_BYTES) fails.push("legacyCap bytes over limit");
  const multibyte = legacyCap("é".repeat(60000));
  if (bytes(multibyte) > LEGACY_BYTES) fails.push("legacyCap multibyte bytes over limit");
  if (multibyte.includes("\uFFFD")) fails.push("legacyCap split a multibyte character");
  const p = runPibash("seq 1 5000");
  if (p.deliveredLines > NATIVE_LINES) fails.push(`pibash delivered ${p.deliveredLines} lines`);
  if (p.deliveredBytes > NATIVE_BYTES) fails.push(`pibash delivered ${p.deliveredBytes} bytes`);
  eq("pibash capped flag", p.capped, true);
  eq("pibash input lines", p.inputLines, 5000);
  const small = runPibash("printf 'ok'");
  eq("pibash small uncapped", small.capped, false);
  if (!small.delivered.startsWith("ok")) fails.push(`pibash small text: ${JSON.stringify(small.delivered)}`);
  const comp = runPibash("seq 1 600");
  eq("pibash compressed flagged", comp.capped, true);
  if (!(comp.inputChars > NATIVE_BYTES)) fails.push(`pibash compressed inputChars ${comp.inputChars}`);
  const px = runPidx(2, "pi");
  if (px.deliveredBytes < 10) fails.push(`pidx pointer missing: ${JSON.stringify(px.delivered)}`);
  return fails;
}

function writeSummary(rows, meta) {
  const fmt = (n) => (n == null ? "-" : n.toLocaleString("en-US"));
  const table = rows.map((r) =>
    `| ${r.id} | ${r.native.tool} | ${fmt(r.native.deliveredBytes)} / ${fmt(r.native.deliveredLines)} | ${fmt(r.native.tokens)} | ${r.uncapped ? fmt(r.uncapped.rawBytes) : "-"} | ${fmt(r.naive.rawBytes)} / ${fmt(r.naive.rawLines)} | ${fmt(r.naive.legacyBytes)} | ${r.reduction.vsLegacy ?? "-"}x |`).join("\n");
  const sumUncapped = rows.reduce((a, r) => a + (r.uncapped?.rawBytes ?? 0), 0);
  const sum = (k) => rows.reduce((a, r) => a + (r.native[k] ?? 0), 0);
  const sumNaive = (k) => rows.reduce((a, r) => a + (r.naive[k] ?? 0), 0);
  const delivered = sum("deliveredBytes"), legacy = sumNaive("legacyBytes"), raw = sumNaive("rawBytes");
  return `# search-tokens — ${SUFFIX}

Corpus: ${meta.head} (${meta.dirty} dirty entries), ${meta.files} tracked files. Single pass, wall-clock, bytes of UTF-8 text that would enter the model context. Token column is chars/4, the estimate pibash itself reports (rust-tools/pibash/src/compress.rs, token_estimate); code tokenizes denser, so treat it as a floor for both arms alike.

## Objective

Per real search task, compare the model-visible output of the native path (pibash ${NATIVE_LINES}-line / ${NATIVE_BYTES}-byte budget, piread window, pidx extract pointer) with the same need answered by the uncapped default command, raw and under the legacy built-in limits (last ${LEGACY_LINES} lines / ${LEGACY_BYTES >> 10} KiB).

## Expected results, checked before the run

- window-read: native ≈ 1,710 B (piread content length) vs 44,374 B for the whole file.
- any pibash task over budget: delivered ≤ ${NATIVE_LINES} lines and ≤ ${NATIVE_BYTES} B (envelope truncation.outputLines/outputBytes).
- inventory: the default command includes node_modules (present in the corpus); fd honours the ignore list.

## Results

| task | native tool | native delivered B / lines | native ~tok | same cmd uncapped B | classic naive raw B / lines | naive legacy-capped B | reduction vs legacy |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
${table}

Totals: native delivered ${fmt(delivered)} B (~${fmt(Math.ceil(delivered / 4))} tok); same commands uncapped ${fmt(sumUncapped)} B; classic naive legacy-capped ${fmt(legacy)} B; classic naive raw ${fmt(raw)} B. Reduction vs legacy-capped: ${(legacy / delivered).toFixed(1)}x; vs raw: ${(raw / delivered).toFixed(1)}x.

Read the columns separately: "same cmd uncapped" is the cap's effect (the budget bounds what enters context, then a targeted follow-up reads the spill); "classic naive raw" adds the tool-choice effect (rg and fd honour the ignore files, grep and find do not).

## Method

Each native row runs the harness binary directly (bin/pibash --command, bin/piread --path, bin/pidx --out) and counts the model-visible field (text, content, pointer + rg count). Each naive row runs the same need as a plain shell command and counts stdout, raw and after applying the legacy truncation. Rerun with: node benchmark/search-tokens/bench.mjs --selftest && node benchmark/search-tokens/bench.mjs --tag <tag>.
`;
}

const fails = selftest();
if (argv.includes("--selftest") || fails.length) {
  console.log(fails.length ? `selftest FAILED:\n${fails.join("\n")}` : "selftest ok");
  process.exit(fails.length ? 1 : 0);
}

const meta = {
  head: spawnSync("git", ["-C", REPO, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout.trim(),
  dirty: spawnSync("git", ["-C", REPO, "status", "--porcelain"], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean).length,
  files: spawnSync("git", ["-C", REPO, "ls-files"], { encoding: "utf8" }).stdout.trim().split("\n").length,
};
const rows = TASKS.map(runTask);
mkdirSync(RESULTS, { recursive: true });
for (const r of rows) appendFileSync(join(RESULTS, `results-${SUFFIX}.ndjson`), JSON.stringify(r) + "\n");
writeFileSync(join(RESULTS, `summary-${SUFFIX}.md`), writeSummary(rows, meta));
for (const r of rows) console.log(`${r.id}: native ${r.native.deliveredBytes} B / ${r.native.deliveredLines} lines (~${r.native.tokens} tok) | uncapped ${r.uncapped?.rawBytes ?? "-"} B | naive raw ${r.naive.rawBytes} B, legacy ${r.naive.legacyBytes} B | ${r.reduction.vsLegacy}x`);
