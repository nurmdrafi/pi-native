#!/usr/bin/env node
/**
 * prompt-audit — greppable checks from the dated-prompt patterns in
 * anthropics/skills (skills/claude-api/shared/prompt-audit.md, Step 4).
 * Wired into `npm run doc:check` so the prompt surface stays audited on every
 * check run, not only during a one-off audit.
 *
 * Scope (default): prompts/, rules/, AGENTS.md, skills/ (Markdown files,
 * recursive) — the model-facing prompt surface this repository ships. Only the
 * doc's mechanical signals are encoded; provenance judgment and the keep-list
 * stay with the reviewer, so a hit is a question to resolve, not a verdict.
 *
 * Findings already reviewed and accepted live in scripts/prompt-audit-baseline.json
 * (keyed by file, pattern group and matched text — line numbers are omitted so
 * edits do not stale the baseline). New findings fail the run; baseline entries
 * that no longer match are reported as stale so they can be pruned.
 *
 * Suppress a single line with `<!-- prompt-audit:allow reason -->` on that line.
 * `--update` rewrites the baseline from current findings (accept them all);
 * `--json` emits machine-readable results; `--paths a,b,c` overrides scope.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const ALLOW = "prompt-audit:allow";
const BASELINE = join(repo, "scripts", "prompt-audit-baseline.json");

/** Per-file count limits exist where the doc flags density, not single hits. */
const rules = [
  { group: "1a pressure", pattern: /\b(?:MUST|NEVER|ALWAYS|CRITICAL|IMPORTANT)\b/g, limit: 4 },
  { group: "1a pressure", pattern: /!!/ },
  { group: "1a pressure", pattern: /\b(?:be|stay) (?:extra|very|especially) (?:careful|cautious)\b/i },
  { group: "1a pressure", pattern: /\bdon'?t be too \w+/i },
  { group: "1a pressure", pattern: /\bdemanding (?:editor|reader|reviewer)\b/i },
  { group: "1a pressure", pattern: /\byou (?:tend to|often|sometimes) \w+/i },
  { group: "1a pressure", pattern: /\b(?:do not|don'?t) (?:be lazy|stop early)\b/i },
  { group: "1a hedge", pattern: /\btry to\b/i },
  { group: "1a hedge", pattern: /\bif possible\b/i },
  { group: "1a hedge", pattern: /\bideally\b/i },
  { group: "1b scaffold", pattern: /\bthink (?:step by step|before (?:you )?act)/i },
  { group: "1b scaffold", pattern: /<scratchpad>|<thinking>|<brainstorm>/i },
  { group: "1b scaffold", pattern: /\buse the think tool\b|\bplan before (?:you )?act/i },
  { group: "1f choreography", pattern: /\b(?:start|begin) (?:your|the|each) (?:response|reply|answer|message|output) with\b/i },
  { group: "1f choreography", pattern: /\bend (?:your|the|each) (?:response|reply|answer|message|output) with\b/i },
  { group: "1f choreography", pattern: /\bsign off\b/i },
  { group: "1e prohibition cluster", pattern: /\b(?:do not|don'?t|never|must not|cannot)\b/gi, limit: 24 },
];

function collect(paths) {
  const files = [];
  for (const entry of paths) {
    const abs = join(repo, entry);
    let stat;
    try { stat = statSync(abs); } catch { continue; }
    if (stat.isFile() && entry.endsWith(".md")) { files.push(abs); continue; }
    if (!stat.isDirectory()) continue;
    const walk = (dir) => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        if (item.name === "node_modules" || item.name.startsWith(".")) continue;
        const child = join(dir, item.name);
        if (item.isDirectory()) walk(child);
        else if (item.name.endsWith(".md")) files.push(child);
      }
    };
    walk(abs);
  }
  return [...new Set(files)];
}

function audit(files) {
  const findings = [];
  for (const file of files) {
    const rel = relative(repo, file).split(sep).join("/");
    const lines = readFileSync(file, "utf8").split("\n");
    for (const rule of rules) {
      let count = 0;
      lines.forEach((line, index) => {
        const source = line + "\n" + (lines[index + 1] ?? "");
        if (source.includes(ALLOW)) return;
        const matches = line.match(rule.pattern);
        if (!matches) return;
        count += matches.length;
        if (!rule.limit) {
          findings.push({ file: rel, line: index + 1, group: rule.group, match: matches[0] });
        }
      });
      if (rule.limit && count > rule.limit) {
        findings.push({ file: rel, line: 0, group: rule.group, match: `${count} hits exceed the per-file limit of ${rule.limit}` });
      }
    }
  }
  return findings;
}

function keyOf(finding) {
  return [finding.file, finding.group, finding.line === 0 ? "@density" : finding.match].join("\u0000");
}

function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const update = args.includes("--update");
  const pathsFlag = args.indexOf("--paths");
  const paths = pathsFlag !== -1 && args[pathsFlag + 1]
    ? args[pathsFlag + 1].split(",")
    : ["prompts", "rules", "AGENTS.md", "skills"];
  const findings = audit(collect(paths));
  let baseline = [];
  try { baseline = JSON.parse(readFileSync(BASELINE, "utf8")); } catch { /* first run: nothing accepted yet */ }
  const accepted = new Set(baseline);
  const fresh = findings.filter((f) => !accepted.has(keyOf(f)));
  const current = new Set(findings.map(keyOf));
  const stale = baseline.filter((k) => !current.has(k));

  if (update) {
    writeFileSync(BASELINE, JSON.stringify([...current].sort(), null, 2) + "\n");
    console.log(`prompt-audit: baseline updated (${current.size} accepted findings)`);
    return;
  }
  if (json) {
    console.log(JSON.stringify({ paths, new: fresh, accepted: findings.length - fresh.length, stale: stale.length }, null, 2));
  } else {
    for (const f of fresh) console.log(`${f.file}:${f.line || "-"}: [${f.group}] ${f.match}`);
    console.log(`prompt-audit: ${fresh.length} new, ${findings.length - fresh.length} accepted, ${stale.length} stale baseline entries — scope: ${paths.join(", ")}`);
  }
  process.exitCode = fresh.length ? 1 : 0;
}

main();
