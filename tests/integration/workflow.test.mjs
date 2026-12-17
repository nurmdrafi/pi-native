import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { registerWorkflowCommand } from '../../extensions/operator-ui/workflow.ts';

const cli = fileURLToPath(new URL('../../scripts/workflow.mjs', import.meta.url));

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'pi-workflow-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  git('init', '-q');
  writeFileSync(join(cwd, 'AGENTS.md'), 'private fixture body\n');
  writeFileSync(join(cwd, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 17-12-2026\n\n### Added\n\n- Fixture\n');
  git('add', '--', 'CHANGELOG.md');
  git('-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', 'feat: fixture');
  const session = join(cwd, 'fixture.jsonl');
  writeFileSync(session, JSON.stringify({ type: 'session', id: 'fixture', cwd }) + '\n');
  return { cwd, session };
}

function run(cwd, ...args) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd, encoding: 'utf8', env: { ...process.env, PI_SESSION_FILE: '', OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '' },
  });
}

test('CLI runs all four workflows against a fixture', (t) => {
  const { cwd, session } = fixture(t);
  for (const [args, pattern] of [
    [['context'], /AGENTS\.md/],
    [['release', 'verify', '1.0.0'], /PASS 1\.0\.0/],
    [['session', '--file', session], /Session fixture/],
    [['check', 'whitespace'], /PASS git/],
  ]) {
    const result = run(cwd, ...args);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, pattern);
    assert.doesNotMatch(result.stdout, /private fixture body/);
  }
});

test('rejects arbitrary shell input, bad names, and missing sessions', (t) => {
  const { cwd } = fixture(t);
  assert.equal(run(cwd, 'constructor').status, 2);
  assert.equal(run(cwd, 'check', 'sh', '-c', 'echo unsupported').status, 2);
  assert.equal(run(cwd, 'release', 'summary', '--all').status, 2);
  assert.equal(run(cwd, 'session', 'current').status, 1);
});

test('slash handler uses the actual active session and only appends a private report', async (t) => {
  const { cwd, session } = fixture(t);
  let handler;
  const reports = [];
  registerWorkflowCommand({
    registerEntryRenderer() {},
    registerCommand(name, command) { assert.equal(name, 'workflow'); handler = command.handler; },
    appendEntry(type, data) { reports.push({ type, data }); },
  });
  const ctx = { cwd, mode: 'tui', hasUI: true, sessionManager: { getSessionFile: () => session } };
  await handler('session current', ctx);
  assert.equal(reports[0].type, 'pi-native-local-workflow');
  assert.match(reports[0].data.sections[0].lines[0].text, /Session fixture/);
  await handler('session --file fixture.jsonl', ctx);
  assert.equal(reports[1].data.title, 'Local workflow failed');
});
