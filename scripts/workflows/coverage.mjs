import { readFileSync, readdirSync } from 'node:fs';

const references = new Map([
  ['context', [['skills/harness-engineer/SKILL.md', 'scripts/context-files.mjs', 'shared helper']]],
  ['review', [['agents/reviewer.md', 'review summary'], ['skills/code-reviewer/SKILL.md', '/workflow review patch']]],
  ['release', [['prompts/update-changelog.md', 'npm run release:prep', 'shared helper']]],
  ['session', [['skills/session-audit/SKILL.md', '/workflow session current']]],
  ['standup', [['prompts/standup.md', '--agent standup collect']]],
  ['check', [['agents/docs-optimizer.md', '--agent check skill'],
    ['skills/skill-manager/SKILL.md', '--agent check skill'],
    ['prompts/commit-and-push.md', '--agent check staged-whitespace'],
    ['skills/harness-engineer/SKILL.md', '--agent check staged-portable']]],
  ['audit', [['skills/session-audit/SKILL.md', '/workflow audit candidates']]],
]);

export function workflowCoverage(registry, group, root = new URL('../../', import.meta.url)) {
  if (group !== undefined && !registry.has(group)) return { code: 2, output: 'Unknown workflow group.' };
  const valid = new Set();
  const direct = new Set();
  const broken = [];
  const lines = [];
  for (const [name, workflow] of registry) {
    if (group !== undefined && name !== group) continue;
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
      (sources.length ? sources.join(', ') : 'no instruction-file link mapped'));
  }
  if (group === undefined) {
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
  if (broken.length) lines.push('Missing integration reference: ' + broken.join(', '));
  lines.push('Links are evidence of a reusable step, not full skill, tool, prompt, or rule coverage.');
  return { code: broken.length ? 1 : 0, output: lines.join('\n') };
}
