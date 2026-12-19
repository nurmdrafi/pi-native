#!/usr/bin/env node
/**
 * Global context budget — what every pi session pays before any repo rule loads.
 *
 * Measured without a model call:
 *   - AGENTS.md and SYSTEM.md in the harness home: loaded from the agent dir in
 *     every repo (resource-loader.js, loadContextFileFromDir(agentDir)).
 *   - Active tool definitions: description + parameter schema + prompt snippet
 *     and guidelines, by importing settings-enabled extensions with a fake pi.
 *     This static estimate covers tools registered synchronously by enabled
 *     extensions; lazy registrations and built-ins need a live startup check.
 *     Tools registered with defaultActive: false are listed but not counted.
 *   - Skills Pi advertises, including package and discovered skills: use Pi's
 *     resource loader and prompt formatter, without loading extensions or installing packages.
 *
 * Prints one JSON line and a summary, exits 1 when a ceiling is exceeded, 2 when
 * an extension cannot be loaded (the measurement would be incomplete). Ceilings
 * sit ~10% above the measured tree so they bite on growth, not on the current
 * state; raise one only with a measurement in the commit message.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DefaultPackageManager, DefaultResourceLoader, SettingsManager, formatSkillsForPrompt } from '@earendil-works/pi-coding-agent';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Measuring context must never install configured packages.
process.env.PI_OFFLINE = '1';

const LIMITS = {
  agentsMdChars: 5300, // measured 4829 after the harness-repo split (2026-11-30)
  systemMdChars: 0, // no global SYSTEM.md or APPEND_SYSTEM.md
  activeToolChars: 1500, // 1245 for enabled, synchronously registered superbash (2026-12-18)
  modelInvocableSkills: 0, // every skill is /skill: only (disable-model-invocation)
};

const chars = (file) => (existsSync(file) ? readFileSync(file, 'utf8').length : 0);

async function loadTools() {
  const tools = [];
  const failed = [];
  const settingsManager = SettingsManager.create(ROOT, ROOT);
  await settingsManager.reload();
  const manager = new DefaultPackageManager({ cwd: ROOT, agentDir: ROOT, settingsManager });
  const resolved = await manager.resolve(async () => 'skip');
  for (const failure of resolved.installFailures ?? []) failed.push(`package ${failure.source}: ${failure.message}`);
  for (const { path: index, enabled } of resolved.extensions) {
    if (!enabled || index.startsWith('builtin:')) continue;
    const fakePi = new Proxy({}, {
      get: (_, prop) => (prop === 'registerTool'
        ? (def) => tools.push({ ext: basename(dirname(index)), def })
        : () => () => {}),
    });
    try {
      (await import(index)).default?.(fakePi);
    } catch (err) {
      failed.push(`${index}: ${err.message}`);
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
const advertised = skills.filter((skill) => !skill.disableModelInvocation);
const advertisedSkills = advertised.map((skill) => skill.name);
const advertisedSkillLocations = advertised.map((skill) => ({
  name: skill.name, path: skill.filePath, scope: skill.sourceInfo?.scope ?? 'unknown',
}));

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
  advertisedSkillLocations,
  skillPromptChars: formatSkillsForPrompt(skills).length,
  activeTools: active.map(({ def }) => def.name),
  gatedTools: gated.map(({ def }) => def.name),
  optInToolChars: Object.fromEntries(gated.map(({ def }) => [def.name, definitionChars(def)])),
  toolMeasurement: 'enabled extensions, synchronous registrations only; verify actual startup separately',
  limits: LIMITS,
  failed,
  over,
}));

const summary = Object.entries(measured)
  .map(([key, value]) => `${key} ${value}${LIMITS[key] !== null ? `/${LIMITS[key]}` : ''}`)
  .join(', ');
for (const skill of advertisedSkillLocations.filter((entry) => entry.scope === 'user')) {
  console.error(`context-budget: global skill auto-injected: ${skill.name} (${skill.path}). Set disable-model-invocation: true in its frontmatter for manual-only use.`);
}
if (failed.length) {
  console.error(`context-budget: FAIL (cannot load ${failed.length} extension(s)) ${summary}`);
  process.exit(2);
}
if (over.length) {
  console.error(`context-budget: FAIL (${over.join('; ')}) ${summary}`);
  process.exit(1);
}
console.log(`context-budget: PASS (${summary})`);
