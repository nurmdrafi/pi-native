import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/context-budget.mjs', import.meta.url));
const modules = fileURLToPath(new URL('../../node_modules', import.meta.url));
const run = (file, env = process.env) => spawnSync(process.execPath, [file], { env, encoding: 'utf8' });

test('the default budget ignores caller tool activation', () => {
  const result = run(script, { ...process.env, BROWSER_TOOL: '1', PI_SUBAGENTS: '1', PI_SUBAGENT_NAME: 'review' });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout.split('\n')[0]);
  assert.ok(report.gatedTools.includes('browser'));
  assert.ok(report.gatedTools.includes('subagent'));
});

test('skill frontmatter requires an actual boolean, not a comment or string', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'context-budget-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'scripts'));
  mkdirSync(join(dir, 'extensions'));
  mkdirSync(join(dir, 'skills', 'probe'), { recursive: true });
  symlinkSync(modules, join(dir, 'node_modules'), 'junction');
  const cli = join(dir, 'scripts', 'context-budget.mjs');
  const skill = join(dir, 'skills', 'probe', 'SKILL.md');
  copyFileSync(script, cli);
  for (const [flag, status] of [
    ['# disable-model-invocation: true', 1],
    ['disable-model-invocation: "true"', 1],
    ['disable-model-invocation: true', 0],
  ]) {
    writeFileSync(skill, `---\nname: probe\n${flag}\n---\n`);
    const result = run(cli);
    assert.equal(result.status, status, `${flag}: ${result.stderr}`);
    assert.equal(JSON.parse(result.stdout.split('\n')[0]).modelInvocableSkills, status);
  }
});
