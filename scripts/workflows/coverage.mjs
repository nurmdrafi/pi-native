import { readFileSync, readdirSync, statSync } from 'node:fs';

const references = new Map([
  ['context', [['skills/harness-engineer/SKILL.md', 'scripts/context-files.mjs', 'shared helper']]],
  ['review', [['agents/reviewer.md', 'scripts/workflows/review/inventory.mjs'], ['skills/code-reviewer/SKILL.md', 'scripts/workflows/review/patch.mjs']]],
  ['release', [['prompts/update-changelog.md', 'npm run release:prep', 'shared helper']]],
  ['session', [['skills/session-audit/SKILL.md', '/workflow session current']]],
  ['standup', [['prompts/standup.md', 'scripts/workflows/standup.mjs']]],
  ['check', [['agents/docs-optimizer.md', 'scripts/workflows/check/skill.mjs'],
    ['skills/skill-manager/SKILL.md', 'scripts/workflows/check/skill.mjs'],
    ['prompts/commit-and-push.md', 'scripts/workflows/check/staged-preflight.mjs'],
    ['skills/harness-engineer/SKILL.md', 'scripts/workflows/check/staged-portable.mjs'],
    ['agents/verifier.md', 'scripts/agents-lint.mjs --check-links'],
    ['prompts/optimize-docs.md', 'scripts/agents-lint.mjs --check-links']]],
  ['audit', [['skills/session-audit/SKILL.md', '/workflow audit candidates']]],
]);


// Representative invocations for each documented mode, including operator-only inputs.
// These resolve a dispatch plan; they never execute a script or touch its data.
const routes = new Map([
  ['context', [[]]],
  ['release', [['summary', 'BASE'], ['detail', 'BASE', 'HEAD', 'GROUP', '1'], ['verify', '1.0.0']]],
  ['session', [['current'], ['current', 'totals'], ['previous'], ['--file', 'fixture.jsonl']]],
  ['review', [['summary'], ['files', '1'], ['patch', 'staged', 'fixture.txt'], ['patch', 'unstaged', 'fixture.txt']]],
  ['audit', [['edit-recovery', '14'], ['usage'], ['usage', '14', '--cohort', 'imported'], ['candidates', '14', '--sessions', 'fixture-sessions', '--end', '2026-12-17T15:06:00Z']]],
  ['watch', [['backlog']]],
  ['standup', [['collect'], ['collect', '2026-12-16..2026-12-17', '--', 'fixture-repo']]],
  ['check', [['whitespace'], ['staged-whitespace'], ['staged-portable'], ['staged-preflight'], ['prompts'], ['skill', 'fixture-skill'], ['instruction-links']]],
]);

function resolves(workflow, args, root) {
  try {
    const [script] = workflow.plan(args, false) || [];
    if (typeof script !== 'string' || !/^(?:[\w-]+\/)*[\w-]+\.mjs$/.test(script)) return false;
    return statSync(new URL('scripts/' + script, root)).isFile();
  } catch {
    return false;
  }
}

export function workflowCoverage(registry, group, root = new URL('../../', import.meta.url)) {
  if (group !== undefined && !registry.has(group)) return { code: 2, output: 'Unknown workflow group.' };
  const valid = new Set();
  const direct = new Set();
  const broken = [];
  const lines = [];
  let probes = 0;
  let usable = 0;
  const brokenRoutes = [];
  for (const [name, workflow] of registry) {
    if (group !== undefined && name !== group) continue;
    const checks = routes.get(name) ?? [];
    if (!checks.length) brokenRoutes.push(name + ': no route probe');
    let linked = 0;
    for (const args of checks) {
      probes++;
      if (resolves(workflow, args, root)) { usable++; linked++; }
      else brokenRoutes.push([name, ...args].join(' '));
    }
    const sources = [];
    for (const [file, marker, kind = "direct route"] of references.get(name) ?? []) {
      try {
        if (!readFileSync(new URL(file, root), 'utf8').includes(marker)) throw new Error();
        valid.add(file);
        if (kind === "direct route") direct.add(file);
        sources.push(file + " [" + kind + "]");
      } catch {
        broken.push(name + ': ' + file);
      }
    }
    lines.push(name + ' (' + (workflow.agent ? 'agent-selectable' : 'operator-only') + '): ' +
      (sources.length ? sources.join(', ') : 'no instruction-file link mapped') +
      ' | ' + linked + '/' + checks.length + ' routes resolve');
  }
  if (group === undefined) {
    for (const name of routes.keys()) if (!registry.has(name)) brokenRoutes.push(name + ': group missing');
    for (const name of references.keys()) if (!registry.has(name)) broken.push(name + ': group missing');
    const dirs = (name) => readdirSync(new URL(name + '/', root), { withFileTypes: true });
    const inventory = {
      agents: dirs('agents').filter((e) => e.isFile() && e.name.endsWith('.md')).length,
      prompts: dirs('prompts').filter((e) => e.isFile() && e.name.endsWith('.md')).length,
      skills: dirs('skills').filter((e) => {
        if (!e.isDirectory()) return false;
        try { return readdirSync(new URL('skills/' + encodeURIComponent(e.name) + '/', root)).includes('SKILL.md'); }
        catch { return false; }
      }).length,
    };
    const linked = (dir) => [...valid].filter((file) => file.startsWith(dir + '/')).length;
    lines.unshift(registry.size + ' workflow groups | unique verified instruction links: ' +
      Object.entries(inventory).map(([dir, count]) => dir + ' ' + linked(dir) + '/' + count).join(', ') +
      ' | direct route references: ' + direct.size);
  }
  lines.push('Dispatch probes: ' + usable + '/' + probes + ' resolve; no recipes executed.');
  if (brokenRoutes.length) lines.push('Broken dispatch: ' + brokenRoutes.join(', '));
  if (broken.length) lines.push('Missing integration reference: ' + broken.join(', '));
  lines.push('Links are evidence of a reusable step, not full skill, tool, prompt, or rule coverage.');
  return { code: (broken.length || brokenRoutes.length) ? 1 : 0, output: lines.join('\n') };
}
