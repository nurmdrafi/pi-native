import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('skill catalog lists only folders with a SKILL.md file', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pi-skill-catalog-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['agents', 'docs', 'scripts', 'skills/real-skill', 'skills/local-reports']) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  const write = (path, text) => writeFileSync(join(root, path), text);
  write('AGENTS.md', '# Rules\n');
  write('package.json', '{}\n');
  write('docs/subagent-orchestration.md', '| Agent | Tools | Role |\n| --- | --- | --- |\n');
  const header = '| Skill | Description | Invocation |\n| --- | --- | --- |\n';
  write('docs/skills.md', header + '| local-reports |  | `/skill:local-reports` |\n');
  write('skills/local-reports/report.md', '# Local report\n');
  write('skills/real-skill/SKILL.md', '---\nname: real-skill\ndescription: A real skill\n---\n');
  const cli = join(root, 'scripts/agents-lint.mjs');
  copyFileSync(new URL('../../scripts/agents-lint.mjs', import.meta.url), cli);

  execFileSync(process.execPath, [cli]);
  assert.equal(readFileSync(join(root, 'docs/skills.md'), 'utf8'),
    header + '| real-skill | A real skill | `/skill:real-skill` |\n');
  assert.match(execFileSync(process.execPath, [cli, '--check-links'], { encoding: 'utf8' }),
    /0 stale roster tables/);
  assert.equal(readFileSync(join(root, 'skills/local-reports/report.md'), 'utf8'), '# Local report\n');
});
