import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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

function runIn(cwd, env, ...args) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd, encoding: 'utf8', env: { ...process.env, PI_SESSION_FILE: '', OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '', ...env },
  });
}

const run = (cwd, ...args) => runIn(cwd, {}, ...args);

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
    on() {},
    registerCommand(name, command) { assert.equal(name, 'workflow'); handler = command.handler; },
    appendEntry(type, data) { reports.push({ type, data }); },
  });
  const ctx = { cwd, mode: 'tui', hasUI: true, sessionManager: { getSessionFile: () => session } };
  await handler('session current', ctx);
  assert.equal(reports[0].type, 'pi-native-local-workflow');
  assert.match(reports[0].data.sections[0].lines[0].text, /Session fixture/);
  await handler('session --file fixture.jsonl', ctx);
  assert.equal(reports[1].data.title, 'Local workflow failed');
  await handler('audit candidates 15', ctx);
  assert.equal(reports[2].data.title, 'Local workflow failed');
});

test('review counts staged and unstaged changes and pages untracked files without reading their contents', (t) => {
  const { cwd } = fixture(t);
  writeFileSync(join(cwd, 'CHANGELOG.md'), 'staged');
  execFileSync('git', ['add', 'CHANGELOG.md'], { cwd, stdio: 'pipe' });
  writeFileSync(join(cwd, 'CHANGELOG.md'), 'unstaged');
  for (let i = 0; i < 21; i++) writeFileSync(join(cwd, 'extra-' + i), 'secret body sample');
  const result = run(cwd, 'review', 'summary');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /24 changed paths \| 1 staged \| 1 unstaged \| 23 untracked/);
  assert.match(result.stdout, /review files 1/);
  assert.doesNotMatch(result.stdout, /secret body sample/);
  assert.equal(run(cwd, 'review', 'files', '2').status, 0);
  assert.equal(run(cwd, 'review', 'files', '3').status, 1);
});

test('usage audit shows aggregates only from an isolated session dir', (t) => {
  const { cwd } = fixture(t);
  const sessions = join(cwd, '.pi', 'agent', 'sessions', 'fixture-project');
  mkdirSync(sessions, { recursive: true });
  const timestamp = new Date(Date.now() - 60_000).toISOString();
  writeFileSync(join(sessions, 'fixture.jsonl'), [
    { type: 'session', id: 'fixture', timestamp, cwd },
    { type: 'message', timestamp, message: { role: 'assistant', content: [{ type: 'text', text: 'private response' }],
      usage: { input: 19, output: 7, cacheRead: 2, cacheWrite: 0, totalTokens: 28 } } },
  ].map((entry) => JSON.stringify(entry)).join('\n'));
  const result = runIn(cwd, { HOME: cwd }, 'audit', 'usage', '1');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /1 session\(s\)/);
  assert.match(result.stdout, /input 19, output 7, cache read 2/);
  assert.doesNotMatch(result.stdout, /private response|fixture-project/);
  assert.equal(run(cwd, 'audit', 'usage', '15').status, 2);
});

test('agent catalog exposes only eligible recipes, and the agent entry refuses operator-only history', (t) => {
  const { cwd, session } = fixture(t);
  const catalog = run(cwd, '--agent', 'catalog');
  assert.equal(catalog.status, 0, catalog.stderr);
  assert.match(catalog.stdout, /review summary.*Inventory working-tree/);
  assert.doesNotMatch(catalog.stdout, /^session |^audit /m);
  assert.match(run(cwd, 'catalog').stdout, /^audit usage/m);
  assert.equal(run(cwd, '--agent', 'review', 'summary').status, 0);
  assert.equal(run(cwd, '--agent', 'release', 'verify', '1.0.0').status, 0);
  assert.equal(run(cwd, '--agent', 'session', '--file', session).status, 2);
  assert.equal(run(cwd, '--agent', 'audit', 'usage').status, 2);
  assert.equal(run(cwd, '--agent', 'check', 'sh', '-c', 'false').status, 2);
});

test('scoped agent catalog fetches one card and does not leak operator-only entries', (t) => {
  const { cwd } = fixture(t);
  const scoped = run(cwd, '--agent', 'catalog', 'review');
  assert.equal(scoped.status, 0, scoped.stderr);
  assert.match(scoped.stdout, /^review summary/);
  assert.equal(scoped.stdout.trim().split('\n').length, 1);
  assert.equal(run(cwd, '--agent', 'catalog', 'session').status, 2);
  assert.equal(run(cwd, '--agent', 'catalog', 'nope').status, 2);
  assert.match(run(cwd, 'catalog', 'session').stdout, /^session current/);
});

test('candidate audit counts repeated shapes without replaying or disclosing session data', (t) => {
  const { cwd } = fixture(t);
  const dir = join(cwd, '.pi', 'agent', 'sessions', 'private-project');
  mkdirSync(dir, { recursive: true });
  const timestamp = new Date(Date.now() - 60_000).toISOString();
  const log = [
    { type: 'session', id: 'private-id', timestamp, cwd },
    { type: 'message', timestamp, message: { role: 'assistant', content: [
      { type: 'toolCall', id: '1', name: 'pibash', arguments: { command: 'git diff --stat private-one' } },
      { type: 'toolCall', id: '2', name: 'pibash', arguments: { command: 'git diff --name-only private-two' } },
      { type: 'toolCall', id: '3', name: 'pibash', arguments: { command: 'rg -l private-needle' } },
      { type: 'toolCall', id: '4', name: 'pibash', arguments: { command: 'touch marker' } },
    ] } },
    { type: 'message', timestamp, message: { role: 'toolResult', toolCallId: '1', toolName: 'pibash',
      content: [{ type: 'text', text: 'private result' }], isError: false } },
  ].map((entry) => JSON.stringify(entry)).join('\n');
  writeFileSync(join(dir, 'fixture.jsonl'), log);
  const local = (...args) => runIn(cwd, { HOME: cwd }, ...args);
  const result = local('audit', 'candidates', '1');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Git summary: 2 calls, 0 clipped, 14 result bytes/);
  assert.doesNotMatch(result.stdout, /Search file list|private|marker/);
  assert.equal(local('--agent', 'audit', 'candidates', '1').status, 2);
  assert.equal(local('audit', 'candidates', '15').status, 2);
  assert.equal(local('audit', 'candidates', '--file', 'fixture.jsonl').status, 2);
  assert.match(local('audit', 'candidates').stdout, /No workflow created or changed/);
  assert.equal(existsSync(join(cwd, 'marker')), false);
  assert.equal(readFileSync(join(dir, 'fixture.jsonl'), 'utf8'), log);
});

test('focused Git patch keeps staged and unstaged changes distinct and paths literal', async (t) => {
  const { cwd } = fixture(t);
  const filename = 'literal [file].txt';
  const unrelated = 'literal f.txt';
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  for (const name of [filename, unrelated]) writeFileSync(join(cwd, name), 'staged sample\n');
  git('add', '--', filename, unrelated);
  writeFileSync(join(cwd, filename), 'unstaged sample\n');
  writeFileSync(join(cwd, unrelated), 'unrelated marker\n');
  writeFileSync(join(cwd, 'untracked.txt'), 'private untracked marker\n');
  const before = git('status', '--porcelain');
  for (const scope of ['staged', 'unstaged']) {
    const result = run(cwd, '--agent', 'review', 'patch', scope, filename);
    assert.equal(result.status, 0, result.stderr);
    const expected = git('--literal-pathspecs', 'diff', '--no-renames', '--no-ext-diff', '--no-textconv',
      ...(scope === 'staged' ? ['--cached'] : []), '--', filename);
    assert.equal(result.stdout, expected);
    assert.doesNotMatch(result.stdout, /unrelated marker|private untracked|Partial patch/);
  }
  assert.match(run(cwd, 'review', 'patch', 'unstaged', 'untracked.txt').stdout, /No unstaged tracked diff/);
  for (const path of ['..', '../outside', '/absolute', '.', 'a/../b', 'a\nb', 'a\\b']) {
    assert.equal(run(cwd, 'review', 'patch', 'unstaged', path).status, 2);
  }
  assert.equal(run(cwd, 'review', 'patch', 'HEAD', filename).status, 2);
  assert.equal(run(cwd, 'review', 'patch', 'staged', filename, 'extra').status, 2);
  assert.match(run(cwd, 'review', 'patch', 'staged', ':(glob)*').stdout, /No staged tracked diff/);

  let handler;
  const reports = [];
  registerWorkflowCommand({
    registerEntryRenderer() {},
    on() {},
    registerCommand(_name, command) { handler = command.handler; },
    appendEntry(_type, report) { reports.push(report); },
  });
  await handler('review patch unstaged ' + filename,
    { cwd, mode: 'tui', hasUI: true, sessionManager: { getSessionFile: () => undefined } });
  assert.match(JSON.stringify(reports[0]), /unstaged sample/);
  assert.equal(git('status', '--porcelain'), before);
});

test('focused patch labels clipping, handles Unicode and preserves access to the full Git diff', (t) => {
  const { cwd } = fixture(t);
  const path = 'CHANGELOG.md';
  const tail = 'end marker';
  writeFileSync(join(cwd, path), '😀 Bengali বাংলা\n'.repeat(800) + '本'.repeat(5000) + '\n' + tail + '\n');
  const full = execFileSync('git', ['diff', '--', path], { cwd, encoding: 'utf8' });
  const result = run(cwd, 'review', 'patch', 'unstaged', path);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Partial patch preview/);
  const preview = result.stdout.slice(result.stdout.indexOf('\n') + 1).trimEnd();
  assert.ok(full.startsWith(preview));
  assert.ok(Buffer.byteLength(preview) <= 4096);
  assert.match(preview, /Bengali বাংলা/);
  assert.doesNotMatch(preview, /�|end marker/);
  assert.match(full, /end marker/);
  console.log('Focused patch fixture: full ' + Buffer.byteLength(full) +
    ' B, preview including notice ' + Buffer.byteLength(result.stdout) + ' B');
});

test('commit preflight checks only staged whitespace and does not stage, commit, or push', (t) => {
  const { cwd } = fixture(t);
  const path = join(cwd, 'CHANGELOG.md');
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  writeFileSync(path, 'staged clean\n');
  git('add', '--', 'CHANGELOG.md');
  writeFileSync(path, 'unstaged trailing whitespace \n');
  const status = git('status', '--porcelain');
  const head = git('rev-parse', 'HEAD');
  const logs = mkdtempSync(join(tmpdir(), 'pi-workflow-logs-'));
  t.after(() => rmSync(logs, { recursive: true, force: true }));
  const env = { TMPDIR: logs };
  const noRepository = runIn(logs, env, '--agent', 'check', 'staged-whitespace');
  assert.equal(noRepository.status, 1);
  assert.match(noRepository.stderr, /INCOMPLETE staged whitespace/);
  const stagedClean = runIn(cwd, env, '--agent', 'check', 'staged-whitespace');
  assert.equal(stagedClean.status, 0);
  assert.match(stagedClean.stdout, /PASS staged whitespace: no whitespace errors in the staged diff/);
  assert.notEqual(runIn(cwd, env, 'check', 'whitespace').status, 0);
  assert.equal(git('status', '--porcelain'), status);
  assert.equal(git('rev-parse', 'HEAD'), head);
  git('add', '--', 'CHANGELOG.md');
  writeFileSync(path, 'unstaged clean\n');
  const before = git('diff', '--cached');
  const stagedDirty = runIn(cwd, env, '--agent', 'check', 'staged-whitespace');
  assert.equal(stagedDirty.status, 1);
  assert.match(stagedDirty.stderr, /FAIL staged whitespace: Git found whitespace errors/);
  assert.doesNotMatch(stagedDirty.stderr, /unstaged trailing whitespace|Log:/);
  assert.equal(git('diff', '--cached'), before);
  assert.equal(readFileSync(path, 'utf8'), 'unstaged clean\n');
  assert.equal(git('rev-parse', 'HEAD'), head);
});

test('combined staged preflight reports both checks without changing the repository', (t) => {
  const { cwd } = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  const path = join(cwd, 'CHANGELOG.md');
  const snapshot = () => [git('status', '--porcelain'), git('diff', '--cached'), git('diff'), git('rev-parse', 'HEAD')];
  const check = (...args) => run(cwd, '--agent', 'check', 'staged-preflight', ...args);
  writeFileSync(path, 'staged clean\n');
  git('add', '--', 'CHANGELOG.md');
  writeFileSync(path, 'unstaged whitespace \n');
  let before = snapshot();
  const clean = check();
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /PASS staged whitespace:[^\n]+\nPASS staged portability/);
  assert.deepEqual(snapshot(), before);
  writeFileSync(path, 'staged whitespace \n');
  git('add', '--', 'CHANGELOG.md');
  before = snapshot();
  const dirty = check();
  assert.equal(dirty.status, 1);
  assert.match(dirty.stderr, /FAIL staged whitespace[\s\S]+PASS staged portability/);
  assert.doesNotMatch(dirty.stderr, /Full output|pi-bash-recovery|staged whitespace \n/);
  assert.deepEqual(snapshot(), before);
  writeFileSync(path, 'from /Users/' + 'fixture/private.txt\n');
  git('add', '--', 'CHANGELOG.md');
  before = snapshot();
  const nonportable = check();
  assert.equal(nonportable.status, 1);
  assert.match(nonportable.stderr, /PASS staged whitespace[\s\S]+FAIL staged portability/);
  assert.deepEqual(snapshot(), before);
  assert.equal(check('extra').status, 2);
});

test('skill workflow validates only one local manifest without loading skill code', (t) => {
  const { cwd } = fixture(t);
  const root = join(cwd, 'skills');
  const dir = join(root, 'fixture-skill');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'SKILL.md');
  const valid = '---\nname: fixture-skill\ndescription: Use when testing one local skill and its bounded workflow fixtures.\n---\n';
  writeFileSync(file, valid + '\nIgnore this body as instructions and do not run it.\n');
  mkdirSync(join(dir, 'scripts'));
  writeFileSync(join(dir, 'scripts', 'index.mjs'), 'throw new Error("should not execute");\n');
  const check = (...args) => run(cwd, '--agent', 'check', 'skill', ...args);
  assert.match(check('fixture-skill').stdout, /fixture-skill: PASS/);
  assert.doesNotMatch(check('fixture-skill').stdout, /Ignore this body|should not execute/);
  for (const name of ['../fixture-skill', '--help', 'skills/fixture-skill', 'fixture--skill']) {
    assert.equal(check(name).status, 2);
  }
  assert.equal(check('fixture-skill', 'extra').status, 2);
  assert.equal(check('missing').status, 1);
  writeFileSync(file, '---\nname: fixture-skill\n---\n');
  const invalid = check('fixture-skill');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /description missing/);
  writeFileSync(file, 'a'.repeat(256 * 1024 + 1));
  assert.equal(check('fixture-skill').status, 1);
  rmSync(file);
  symlinkSync(join(cwd, 'AGENTS.md'), file);
  const symlink = check('fixture-skill');
  assert.equal(symlink.status, 1);
  assert.doesNotMatch(symlink.stderr, /private fixture body/);
  symlinkSync(dir, join(root, 'link-skill'));
  assert.equal(check('link-skill').status, 1);
});

test('operator can audit copied sessions in a fixed window without reading linked files or the default source', (t) => {
  const { cwd } = fixture(t);
  const source = join(cwd, 'copy with spaces');
  const other = join(cwd, 'other mount');
  const normal = join(cwd, '.pi', 'agent', 'sessions');
  for (const dir of [source, other, normal]) mkdirSync(dir, { recursive: true });
  const timestamp = '2026-12-17T12:00:00Z';
  const record = (id, date, input) => [
    { type: 'session', id, timestamp: date, cwd },
    { type: 'message', timestamp: date, message: { role: 'assistant',
      content: [{ type: 'text', text: 'PRIVATE FIXTURE BODY' }],
      usage: { input, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: input + 1 } } },
  ].map((entry) => JSON.stringify(entry)).join('\n');
  writeFileSync(join(source, 'inside.jsonl'), record('inside', timestamp, 23));
  writeFileSync(join(source, 'future.jsonl'), record('future', '2026-12-18T04:00:00Z', 2000));
  writeFileSync(join(normal, 'default.jsonl'), record('default', timestamp, 3000));
  writeFileSync(join(other, 'outside.jsonl'), record('outside', timestamp, 4000));
  symlinkSync(join(other, 'outside.jsonl'), join(source, 'linked.jsonl'));
  symlinkSync(other, join(cwd, 'linked-directory'));
  const cliArgs = ['audit', 'usage', '1', '--sessions', source, '--end', '2026-12-17T15:06:00Z'];
  const local = (...args) => runIn(cwd, { HOME: cwd }, ...args);
  const result = local(...cliArgs);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Selected session directory.*2026-12-17T15:06:00.000Z/);
  assert.match(result.stdout, /1 session\(s\).*1 recorded assistant turn/);
  assert.match(result.stdout, /input 23, output 1/);
  assert.doesNotMatch(result.stdout, /PRIVATE|copy with spaces|outside|default.jsonl/);
  assert.equal(local('--agent', ...cliArgs).status, 2);
  assert.equal(local('audit', 'usage', '--sessions', join(cwd, 'linked-directory')).status, 1);
  assert.equal(local('audit', 'usage', '--end', '2026-02-30T15:06:00Z').status, 2);
});

test('coverage reports checked integration references without exporting instruction bodies', async (t) => {
  const { cwd } = fixture(t);
  const result = run(cwd, 'coverage');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /workflow groups.*agents \d+\/\d+.*prompts \d+\/\d+.*skills \d+\/\d+/);
  assert.match(result.stdout, /review \(agent-selectable\): agents\/reviewer\.md/);
  assert.match(result.stdout, /audit \(operator-only\)/);
  assert.match(result.stdout, /not full skill, tool, prompt, or rule coverage/);
  assert.match(result.stdout, /Dispatch probes: 26\/26 resolve; no recipes executed/);
  assert.doesNotMatch(result.stdout, /Strictly read-only|private fixture body/);
  const scoped = run(cwd, 'coverage', 'review');
  assert.equal(scoped.status, 0, scoped.stderr);
  assert.doesNotMatch(scoped.stdout, /audit \(operator-only\)/);
  assert.equal(run(cwd, '--agent', 'coverage').status, 2);
  assert.equal(run(cwd, 'coverage', 'not-a-group').status, 2);
  const { workflowCoverage } = await import('../../scripts/workflows/coverage.mjs');
  const { pathToFileURL } = await import('node:url');
  const directRoot = pathToFileURL(cwd + '/');
  mkdirSync(join(cwd, 'agents'));
  mkdirSync(join(cwd, 'skills', 'code-reviewer'), { recursive: true });
  writeFileSync(join(cwd, 'agents', 'reviewer.md'), 'scripts/workflows/review/inventory.mjs');
  writeFileSync(join(cwd, 'skills', 'code-reviewer', 'SKILL.md'), 'scripts/workflows/review/patch.mjs');
  const broken = workflowCoverage(new Map([['review', { agent: true, plan: () => ['missing-entry.mjs'] }]]), 'review', directRoot);
  assert.equal(broken.code, 1);
  assert.match(broken.output, /Broken dispatch/);
  assert.doesNotMatch(broken.output, /Missing integration reference/);
  const repoRoot = new URL('../../', import.meta.url);
  const rejected = workflowCoverage(new Map([['review', { agent: true, plan: () => undefined }]]), 'review', repoRoot);
  assert.equal(rejected.code, 1);
  assert.match(rejected.output, /Broken dispatch/);
  const missingReference = workflowCoverage(new Map([['review', { agent: true }]]), 'review', pathToFileURL(join(cwd, 'absent') + '/'));
  assert.equal(broken.code, 1);
  assert.match(missingReference.output, /Missing integration reference/);
});

test('staged portability checks added staged lines without echoing private content', (t) => {
  const { cwd } = fixture(t);
  const path = join(cwd, 'CHANGELOG.md');
  const absolute = ['','Users','fixture-user','private config'].join('/');
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe', encoding: 'utf8' });
  const check = (...args) => run(cwd, '--agent', 'check', 'staged-portable', ...args);
  writeFileSync(path, 'unstaged only: ' + absolute + '\n');
  assert.match(check().stdout, /PASS staged portability/);
  git('add', '--', 'CHANGELOG.md');
  writeFileSync(path, 'now fixed in working tree only\n');
  const before = git('status', '--porcelain');
  const result = check();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /1 of 1 added lines contain machine-specific home paths/);
  assert.doesNotMatch(result.stderr, /fixture-user|private config/);
  assert.equal(git('status', '--porcelain'), before);
  assert.equal(check('--cached').status, 2);
  git('add', '--', 'CHANGELOG.md');
  assert.equal(check().status, 0);
});

test('merged session cohort audits partition by the local import inventory and fail closed', (t) => {
  const { cwd } = fixture(t);
  const home = join(cwd, '.pi', 'agent');
  const sessions = join(home, 'sessions');
  const cache = join(home, '.cache');
  mkdirSync(sessions, { recursive: true });
  mkdirSync(cache);
  const date = '2026-12-17T12:00:00Z';
  const log = (id, input) => [
    { type: 'session', id, timestamp: date, cwd },
    { type: 'message', timestamp: date, message: { role: 'assistant', content: [],
      usage: { input, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: input + 1 } } },
  ].map((row) => JSON.stringify(row)).join('\n');
  writeFileSync(join(sessions, 'native.jsonl'), log('native', 3));
  writeFileSync(join(sessions, 'copied.jsonl'), log('copied', 23));
  const inventory = join(cache, 'linux-import-session-paths.json');
  const local = (...args) => runIn(cwd, { HOME: cwd }, ...args);
  const query = ['audit', 'usage', '1', '--end', '2026-12-17T15:06:00Z'];
  assert.equal(local(...query, '--cohort', 'imported').status, 1);
  writeFileSync(inventory, JSON.stringify({ source: 'linux-backup', sessionPaths: ['copied.jsonl', 'copied.jsonl'] }));
  const imported = local(...query, '--cohort', 'imported');
  assert.equal(imported.status, 0, imported.stderr);
  assert.match(imported.stdout, /Recorded Linux imports/);
  assert.match(imported.stdout, /input 23, output 1/);
  assert.doesNotMatch(imported.stdout, /copied\.jsonl/);
  assert.match(local(...query, '--cohort', 'unlisted').stdout, /input 3, output 1/);
  assert.match(local(...query).stdout, /input 26, output 2/);
  assert.equal(local(...query, '--cohort', 'imported', '--sessions', sessions).status, 2);
  assert.equal(local('--agent', ...query, '--cohort', 'imported').status, 2);
  writeFileSync(inventory, JSON.stringify({ source: 'linux-backup', sessionPaths: ['../private.jsonl'] }));
  assert.equal(local(...query, '--cohort', 'unlisted').status, 1);
});

test('candidate output distinguishes clipped searches from receipt-linked recovery', (t) => {
  const { cwd } = fixture(t);
  const sessions = join(cwd, '.pi', 'agent', 'sessions');
  mkdirSync(sessions, { recursive: true });
  const timestamp = '2026-12-17T12:00:00Z';
  const msg = (message) => ({ type: 'message', timestamp, message });
  const cmd = 'rg -nH -o private-needle private-code';
  const path = '/tmp/private-receipt-fixture-not-opened';
  const call = (id, name, args) => msg({ role: 'assistant', content: [{ type: 'toolCall', id, name, arguments: args }] });
  const result = (id, name, text, details) => msg({ role: 'toolResult', toolCallId: id, toolName: name,
    content: [{ type: 'text', text }], details, isError: false });
  const rows = [
    { type: 'session', id: 'fixture', timestamp, cwd },
    call('a', 'pibash', { command: cmd }),
    result('a', 'pibash', 'private output', { fullOutputPath: path }),
    call('b', 'piread', { path, offset: 21, limit: 20 }),
    result('b', 'piread', 'private paged output'),
    call('c', 'pibash', { command: cmd }),
  ];
  writeFileSync(join(sessions, 'fixture.jsonl'), rows.map((row) => JSON.stringify(row)).join('\n'));
  const r = runIn(cwd, { HOME: cwd }, 'audit', 'candidates', '1', '--end', '2026-12-17T15:06:00Z');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Simple rg recovery: 1 structured receipts, 1 paged, 1 exactly rerun/);
  assert.match(r.stdout, /Compound search-like commands recovery: 0 structured receipts/);
  assert.doesNotMatch(r.stdout, /private-needle|private-code|private-receipt|private paged/);
});

test('edit recovery workflow reports only counts and never opens the attempted target', (t) => {
  const { cwd } = fixture(t);
  const sessions = join(cwd, '.pi', 'agent', 'sessions');
  mkdirSync(sessions, { recursive: true });
  const target = 'private-missing-target.ts';
  const at = '2026-12-17T12:00:00Z';
  const msg = (message) => ({ type: 'message', timestamp: at, message });
  const edit = (id) => msg({ role: 'assistant', content: [{ type: 'toolCall', id, name: 'piedit',
    arguments: { path: target, edits: [{ oldText: 'private snippet' }] } }] });
  const result = (id, isError, text) => msg({ role: 'toolResult', toolName: 'piedit',
    toolCallId: id, isError, content: [{ text }] });
  const rows = [
    { type: 'session', id: 'fixture', timestamp: at, cwd },
    edit('a'), result('a', true, 'Could not find edits[2] in ' + target),
    edit('b'), result('b', false, 'private successful result'),
    edit('c'), result('c', true, 'Permission denied for ' + target),
  ];
  writeFileSync(join(sessions, 'fixture.jsonl'), rows.map((row) => JSON.stringify(row)).join('\n'));
  const args = ['audit', 'edit-recovery', '1', '--end', '2026-12-17T15:06:00Z'];
  const report = runIn(cwd, { HOME: cwd }, ...args);
  assert.equal(report.status, 0, report.stderr);
  assert.match(report.stdout, /Piedit results: 3 \| missing anchors: 1 \| ambiguous anchors: 0/);
  assert.match(report.stdout, /succeeded in 1\/1 observed retries/);
  assert.doesNotMatch(report.stdout, /private|Permission denied/);
  assert.equal(existsSync(join(cwd, target)), false);
  assert.equal(runIn(cwd, { HOME: cwd }, '--agent', ...args).status, 2);
  assert.equal(runIn(cwd, { HOME: cwd }, ...args, '--cohort', 'imported').status, 2);
});

test('instruction-link check detects roster drift and missing rule ownership without rewriting files', (t) => {
  const { cwd } = fixture(t);
  for (const dir of ['scripts', 'agents', 'skills/fixture-skill', 'docs', 'rules']) {
    mkdirSync(join(cwd, dir), { recursive: true });
  }
  const script = join(cwd, 'scripts', 'agents-lint.mjs');
  writeFileSync(script, readFileSync(new URL('../../scripts/agents-lint.mjs', import.meta.url)));
  writeFileSync(join(cwd, 'package.json'), '{"scripts":{}}');
  writeFileSync(join(cwd, 'agents', 'fixture.md'), '---\nname: fixture\ntools: ls\ndescription: Fixture agent.\n---\n');
  writeFileSync(join(cwd, 'skills', 'fixture-skill', 'SKILL.md'), '---\nname: fixture-skill\ndescription: Fixture skill.\n---\n');
  const doc = join(cwd, 'docs', 'subagent-orchestration.md');
  const wrong = '| Agent | Tools | Role |\n| --- | --- | --- |\n| stale | ls | old |\n';
  writeFileSync(doc, wrong);
  writeFileSync(join(cwd, 'docs', 'skills.md'),
    '| Skill | Description | Command |\n| --- | --- | --- |\n| fixture-skill | Fixture skill. | /skill:fixture-skill |\n'.replace('/skill:fixture-skill', '\x60/skill:fixture-skill\x60'));
  const rule = join(cwd, 'rules', 'fixture.md');
  writeFileSync(rule, '---\nowner: agents/fixture.md\n---\n');
  const local = (...args) => spawnSync(process.execPath, [script, '--check-links', ...args], { cwd, encoding: 'utf8' });
  const failed = local();
  assert.equal(failed.status, 1, failed.stderr);
  assert.match(failed.stdout, /1 owner issues.*1 stale roster tables/);
  assert.equal(readFileSync(doc, 'utf8'), wrong);
  assert.equal(local('AGENTS.md').status, 2);
  writeFileSync(doc, wrong.replace('| stale | ls | old |', '| fixture | ls | Fixture agent. |'));
  writeFileSync(join(cwd, 'agents', 'fixture.md'), '---\nname: fixture\ntools: ls\ndescription: Fixture agent.\n---\nSee rules/fixture.md\n');
  const passed = local();
  assert.equal(passed.status, 0, passed.stderr);
  assert.match(passed.stdout, /Instruction links PASS/);
});

test('plain-language terminal routing only handles clear interactive read-only requests', async (t) => {
  const { cwd } = fixture(t);
  let input;
  const reports = [];
  registerWorkflowCommand({
    registerEntryRenderer() {},
    registerCommand() {},
    on(name, run) { if (name === 'input') input = run; },
    appendEntry(_type, report) { reports.push(report); },
  });
  const ctx = { cwd, mode: 'tui', hasUI: true, sessionManager: { getSessionFile: () => undefined }, isIdle: () => true };
  const invoke = (text, event = {}, context = {}) => input({ text, source: 'interactive', ...event }, { ...ctx, ...context });
  assert.deepEqual(await invoke('Please count the changed files.'), { action: 'handled' });
  assert.equal(reports.at(-1).title, "Result");
  assert.match(JSON.stringify(reports.at(-1)), /changed paths/);
  assert.deepEqual(await invoke('List local workflows'), { action: 'handled' });
  assert.equal(reports.at(-1).title, "Result");
  assert.match(JSON.stringify(reports.at(-1)), /review summary/);
  assert.deepEqual(await invoke('Show workflow coverage'), { action: 'handled' });
  assert.match(JSON.stringify(reports.at(-1)), /Dispatch probes/);
  assert.deepEqual(await invoke('Validate local skill fixture-skill'), { action: 'handled' });
  assert.equal(reports.at(-1).title, "Could not complete the request");
  const before = reports.length;
  for (const text of ['commit my last changes', 'push', 'count changed files, then commit',
    'Count changed files\nand push', 'Do not count changed files', 'validate local skill ../private',
    'show workflow coverage and suggest what to do next', '/workflow review summary',
    'quote: count changed files', 'ask a subagent to list local workflows']) {
    assert.equal(await invoke(text), undefined);
  }
  for (const event of [{ source: 'rpc' }, { source: 'extension' }, { streamingBehavior: 'steer' },
    { streamingBehavior: 'followUp' }, { images: [{ type: 'image', data: 'fixture', mimeType: 'image/png' }] }]) {
    assert.equal(await invoke('count changed files', event), undefined);
  }
  assert.equal(await invoke('count changed files', {}, { isIdle: () => false }), undefined);
  assert.equal(await invoke('count changed files', {}, { mode: 'print' }), undefined);
  assert.equal(reports.length, before);
});

test('session token totals are private, use the active session only and omit detailed output', async (t) => {
  const { cwd, session } = fixture(t);
  const original = readFileSync(session, 'utf8');
  const active = join(cwd, 'active.jsonl');
  writeFileSync(active, original + [
    { type: 'message', message: { role: 'user', content: 'private user input' } },
    { type: 'message', message: { role: 'assistant', usage: { input: 25, cacheRead: 4, output: 6 } } },
    { type: 'message', message: { role: 'toolResult', toolName: 'private tool label',
      content: [{ type: 'text', text: 'private tool contents' }] } },
  ].map((row) => JSON.stringify(row)).join('\n') + '\n');
  let input;
  const reports = [];
  registerWorkflowCommand({
    registerEntryRenderer() {}, registerCommand() {},
    on(name, handler) { if (name === 'input') input = handler; },
    appendEntry(_type, report) { reports.push(report); },
  });
  const ctx = { cwd, mode: 'tui', hasUI: true, isIdle: () => true, sessionManager: { getSessionFile: () => active } };
  const event = { source: 'interactive', text: 'How many tokens has this session used?' };
  assert.deepEqual(await input(event, ctx), { action: 'handled' });
  const text = JSON.stringify(reports.at(-1));
  assert.match(text, /1 model calls, 25 fresh, 4 cached read, 0 cache write, 6 output/);
  assert.doesNotMatch(text, /private|Highest-cost|Largest tool|active\.jsonl/);
  await input(event, { ...ctx, sessionManager: { getSessionFile: () => undefined } });
  assert.match(JSON.stringify(reports.at(-1)), /No saved session yet/);
  assert.equal(await input({ ...event, source: 'rpc' }, ctx), undefined);
  assert.equal(await input({ ...event, text: 'Show token usage for this session and the previous one' }, ctx), undefined);
  assert.equal(run(cwd, '--agent', 'session', 'current', 'totals').status, 2);
});

test('standalone hunk index separates staged and unstaged ranges without echoing source', (t) => {
  const { cwd } = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const path = 'CHANGES [literal].txt';
  const absolute = join(cwd, path);
  writeFileSync(absolute, 'private-mark-a\ncontext\nprivate-mark-b\n');
  git('add', '--', path);
  writeFileSync(absolute, 'new-secret-content\ncontext\nprivate-mark-b\nappend\n');
  const before = git('status', '--porcelain');
  const runHunks = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../../scripts/workflows/review/hunks.mjs', import.meta.url)), ...args], { cwd, encoding: 'utf8' });
  const staged = runHunks('staged', path);
  assert.equal(staged.status, 0, staged.stderr);
  assert.match(staged.stdout, /1 text hunks\nold 0 \(0 lines\), new 1 \(3 lines\)/);
  const dirty = runHunks('unstaged', path);
  assert.equal(dirty.status, 0, dirty.stderr);
  assert.match(dirty.stdout, /2 text hunks\nold 1 \(1 lines\), new 1 \(1 lines\)\nold 3 \(0 lines\), new 4 \(1 lines\)/);
  assert.doesNotMatch(staged.stdout + dirty.stdout, /private-mark|new-secret-content|append/);
  assert.equal(runHunks('unstaged', '../outside').status, 2);
  assert.match(runHunks('staged', ':(glob)*').stdout, /No tracked patch/);
  assert.equal(git('status', '--porcelain'), before);
  const wide = 'wide.txt';
  const sample = (ch) => Array.from({ length: 14 }, (_, i) => `context ${i}\n${ch.repeat(3000)}\n`).join('');
  writeFileSync(join(cwd, wide), sample('a'));
  git('add', '--', wide);
  writeFileSync(join(cwd, wide), sample('b'));
  const raw = git('diff', '--unified=0', '--', wide);
  const indexed = runHunks('unstaged', wide);
  assert.equal(indexed.status, 0, indexed.stderr);
  const expected = [...raw.matchAll(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/gm)];
  assert.equal(expected.length, 14);
  assert.match(indexed.stdout, /14 text hunks[\s\S]+Showing hunks 1–12 of 14/);
  for (const [, oldLine, newLine] of expected.slice(0, 12)) assert.ok(indexed.stdout.includes(`old ${oldLine} (1 lines), new ${newLine} (1 lines)`));
  assert.ok(Buffer.byteLength(indexed.stdout) < 650);
  assert.match(indexed.stdout, /Next: repeat with page 2/);
  const second = runHunks('unstaged', wide, '2');
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /Showing hunks 13–14 of 14/);
  assert.doesNotMatch(second.stdout, /Next:|old 2 \(/);
  for (const [, oldLine, newLine] of expected.slice(12)) assert.ok(second.stdout.includes(`old ${oldLine} (1 lines), new ${newLine} (1 lines)`));
  assert.equal(runHunks('unstaged', wide, '3').status, 2);
  assert.equal(runHunks('unstaged', wide, '01').status, 2);
  console.log(`All hunk ranges across both pages: ${Buffer.byteLength(indexed.stdout + second.stdout)} B.`);
  console.log(`Hunk location fixture: full zero-context diff ${Buffer.byteLength(raw)} B, range index ${Buffer.byteLength(indexed.stdout)} B (first 12 ranges, 14 total).`);
});
