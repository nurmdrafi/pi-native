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

test('the default budget ignores caller tool activation', (t) => {
  // The live budget intentionally sees user skills. This fixture checks tool
  // activation against repository defaults, not the developer's home inventory.
  const home = mkdtempSync(join(tmpdir(), 'context-budget-home-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const result = run(script, { ...process.env, HOME: home, USERPROFILE: home,
    BROWSER_TOOL: '1', PI_SUBAGENTS: '1', PI_SUBAGENT_NAME: 'review' });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout.split('\n')[0]);
  assert.deepEqual(report.activeTools, ['superbash']);
  assert.ok(!report.activeTools.includes('browser'));
  assert.ok(!report.activeTools.includes('subagent'));
  assert.match(report.toolMeasurement, /synchronous registrations only/);
});

test('global auto-invoked skills report their editable path', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'context-budget-global-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const skillDir = join(home, '.agents', 'skills', 'probe');
  const skill = join(skillDir, 'SKILL.md');
  mkdirSync(skillDir, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  writeFileSync(skill, '---\nname: probe\ndescription: Global probe\n---\n');
  const result = run(script, env);
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes(`global skill auto-injected: probe (${skill})`));
  assert.match(result.stderr, /disable-model-invocation: true/);
  const report = JSON.parse(result.stdout.split('\n')[0]);
  assert.deepEqual(report.advertisedSkillLocations, [{ name: 'probe', path: skill, scope: 'user' }]);
  writeFileSync(skill, '---\nname: probe\ndescription: Global probe\ndisable-model-invocation: true\n---\n');
  const fixed = run(script, env);
  assert.equal(fixed.status, 0, fixed.stderr);
  assert.doesNotMatch(fixed.stderr, /global skill auto-injected/);
});

test('disabled extensions are not counted in the static budget', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'context-budget-extensions-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'scripts'));
  mkdirSync(join(dir, 'extensions', 'enabled'), { recursive: true });
  mkdirSync(join(dir, 'extensions', 'disabled'), { recursive: true });
  symlinkSync(modules, join(dir, 'node_modules'), 'junction');
  const cli = join(dir, 'scripts', 'context-budget.mjs');
  copyFileSync(script, cli);
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ extensions: ['!extensions/**', '+extensions/enabled/index.ts'] }));
  for (const name of ['enabled', 'disabled']) {
    writeFileSync(join(dir, 'extensions', name, 'index.ts'),
      `export default pi => pi.registerTool({ name: '${name}', description: '${name}', parameters: {} });\n`);
  }
  const result = run(cli, { ...process.env, HOME: dir, USERPROFILE: dir });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout.split('\n')[0]);
  assert.deepEqual(report.activeTools, ['enabled']);
});

test('the budget checks advertised package skills, including Pi package filters', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'context-budget-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'scripts'));
  mkdirSync(join(dir, 'extensions'));
  mkdirSync(join(dir, 'fixture-package', 'skills', 'probe'), { recursive: true });
  const settings = join(dir, 'settings.json');
  const source = './fixture-package';
  writeFileSync(settings, JSON.stringify({ packages: [source] }));
  symlinkSync(modules, join(dir, 'node_modules'), 'junction');
  const cli = join(dir, 'scripts', 'context-budget.mjs');
  const skill = join(dir, 'fixture-package', 'skills', 'probe', 'SKILL.md');
  const env = { ...process.env, HOME: dir, USERPROFILE: dir };
  copyFileSync(script, cli);
  for (const [flag, status] of [
    ['# disable-model-invocation: true', 1],
    ['disable-model-invocation: "true"', 1],
    ['disable-model-invocation: true', 0],
  ]) {
    writeFileSync(skill, `---\nname: probe\ndescription: Package probe\n${flag}\n---\n`);
    const result = run(cli, env);
    assert.equal(result.status, status, `${flag}: ${result.stderr}`);
    const report = JSON.parse(result.stdout.split('\n')[0]);
    assert.equal(report.modelInvocableSkills, status);
    assert.equal(report.skillPromptChars > 0, Boolean(status));
  }
  writeFileSync(skill, '---\nname: probe\ndescription: Package probe\n---\n');
  writeFileSync(settings, JSON.stringify({ packages: [{ source, skills: [] }] }));
  const filtered = run(cli, env);
  assert.equal(filtered.status, 0, filtered.stderr);
  assert.equal(JSON.parse(filtered.stdout.split('\n')[0]).skillPromptChars, 0);
});
