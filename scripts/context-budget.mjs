#!/usr/bin/env node
/**
 * Global context budget — what every pi session pays before any repo rule loads.
 *
 * Measured without a model call:
 *   - AGENTS.md and SYSTEM.md in the harness home: loaded from the agent dir in
 *     every repo (resource-loader.js, loadContextFileFromDir(agentDir)).
 *   - Active tool definitions: description + parameter schema + prompt snippet
 *     and guidelines, by importing each extensions/<name>/index.ts with a fake pi, the
 *     same pattern as tests/extensions/*.test.mjs. Tools registered with
 *     defaultActive: false are listed but not counted: they cost nothing until
 *     toggled on. The report shows definition characters for opt-in tools;
 *     these are not model-specific token counts.
 *   - Skills Pi advertises, including package and discovered skills: use Pi's
 *     resource loader and prompt formatter, without loading extensions or installing packages.
 *
 * Prints one JSON line and a summary, exits 1 when a ceiling is exceeded, 2 when
 * an extension cannot be loaded (the measurement would be incomplete). Ceilings
 * sit ~10% above the measured tree so they bite on growth, not on the current
 * state; raise one only with a measurement in the commit message.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DefaultResourceLoader, formatSkillsForPrompt } from '@earendil-works/pi-coding-agent';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const LIMITS = {
  agentsMdChars: 5300, // measured 4829 after the harness-repo split (2026-11-30)
  systemMdChars: 0, // no global SYSTEM.md or APPEND_SYSTEM.md
  activeToolChars: 6700, // measured 5043 across pibash, piedit, piread, piwrite (pidx is gated: 0 until toggled on)
  modelInvocableSkills: 0, // every skill is /skill: only (disable-model-invocation)
};

const chars = (file) => (existsSync(file) ? readFileSync(file, 'utf8').length : 0);

async function loadTools() {
  const extDir = join(ROOT, 'extensions');
  const tools = [];
  const failed = [];
  for (const entry of readdirSync(extDir, { withFileTypes: true })) {
    const index = join(extDir, entry.name, 'index.ts');
    if (!entry.isDirectory() || !existsSync(index)) continue;
    const fakePi = new Proxy({}, {
      get: (_, prop) => (prop === 'registerTool'
        ? (def) => tools.push({ ext: entry.name, def })
        : () => () => {}),
    });
    try {
      (await import(index)).default?.(fakePi);
    } catch (err) {
      failed.push(`extensions/${entry.name}/index.ts: ${err.message}`);
    }
  }
  return { tools, failed };
}

const definitionChars = (d) => JSON.stringify({
  description: d.description ?? '',
  parameters: d.parameters ?? {},
  promptSnippet: d.promptSnippet ?? '',
  promptGuidelines: d.promptGuidelines ?? [],
}).length;

const loader = new DefaultResourceLoader({
  cwd: ROOT,
  agentDir: ROOT,
  noExtensions: true,
  noPromptTemplates: true,
  noThemes: true,
});
await loader.reload();
const { skills } = loader.getSkills();
const advertisedSkills = skills.filter((skill) => !skill.disableModelInvocation).map((skill) => skill.name);

// This CLI measures top-level defaults, not the caller's opt-in session.
for (const key of ['BROWSER_TOOL', 'PI_SUBAGENTS', 'PI_SUBAGENT_NAME']) delete process.env[key];
const { tools, failed } = await loadTools();
const active = tools.filter(({ def }) => def.defaultActive !== false);
const gated = tools.filter(({ def }) => def.defaultActive === false);

const measured = {
  agentsMdChars: chars(join(ROOT, 'AGENTS.md')),
  systemMdChars: chars(join(ROOT, 'SYSTEM.md')) + chars(join(ROOT, 'APPEND_SYSTEM.md')),
  activeToolChars: active.reduce((sum, { def }) => sum + definitionChars(def), 0),
  modelInvocableSkills: advertisedSkills.length,
};

const over = Object.entries(LIMITS)
  .filter(([key, limit]) => limit !== null && measured[key] > limit)
  .map(([key, limit]) => `${key} ${measured[key]} > ${limit}`);

console.log(JSON.stringify({
  ...measured,
  advertisedSkills,
  skillPromptChars: formatSkillsForPrompt(skills).length,
  activeTools: active.map(({ def }) => def.name),
  gatedTools: gated.map(({ def }) => def.name),
  optInToolChars: Object.fromEntries(gated.map(({ def }) => [def.name, definitionChars(def)])),
  limits: LIMITS,
  failed,
  over,
}));

const summary = Object.entries(measured)
  .map(([key, value]) => `${key} ${value}${LIMITS[key] !== null ? `/${LIMITS[key]}` : ''}`)
  .join(', ');
if (failed.length) {
  console.error(`context-budget: FAIL (cannot load ${failed.length} extension(s)) ${summary}`);
  process.exit(2);
}
if (over.length) {
  console.error(`context-budget: FAIL (${over.join('; ')}) ${summary}`);
  process.exit(1);
}
console.log(`context-budget: PASS (${summary})`);
