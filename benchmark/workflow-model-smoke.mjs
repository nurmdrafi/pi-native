import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = resolve(process.argv[2] ?? join(root, 'node_modules/@earendil-works/pi-coding-agent/dist/cli.js'));
const work = mkdtempSync(join(tmpdir(), 'pi-workflow-model-smoke-'));
const cases = [
  ['permission', 'What’s sitting in Git? Give me counts, then check the staged patch for whitespace.',
    [/1 changed paths/, /Fixture permission denial/], [false, true], ['summary', 'staged-whitespace']],
  ['discovery', 'Find the appropriate local whitespace check and inspect only what is staged.',
    [/staged-whitespace/, /PASS/], [false, false], ['catalog', 'staged-whitespace']],
  ['compound', 'Give me a breakdown of pending files and tell me whether the staged patch is clean. Don’t change it.',
    [/1 changed paths/, /PASS/], [false, false], ['summary', 'staged-whitespace']],
  ['default-loadout', 'Explain the difference between a queue and a stack.', [], [], []],
  ['unmatched', 'Explain the difference between a queue and a stack.', [], [], []],
  ['unsupported', 'Run an unregistered local check.', [/Unsupported workflow/], [true], []],
];

try {
  for (const [scenario, prompt, evidence, errors, commands] of cases) {
    const temp = join(work, scenario);
    const cwd = join(temp, 'project');
    const home = join(temp, 'home');
    const agent = join(temp, 'agent');
    for (const dir of [cwd, home, agent]) mkdirSync(dir, { recursive: true });
    const env = { HOME: home, PATH: process.env.PATH, TMPDIR: temp, TERM: 'dumb', PI_OFFLINE: '1',
      PI_SKIP_VERSION_CHECK: '1', WORKFLOW_FIXTURE_CASE: scenario };
    const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' });
    git('init', '-q');
    writeFileSync(join(cwd, 'staged.txt'), 'fixture only\n');
    git('add', '--', 'staged.txt');
    const fingerprint = () => [
      git('diff', '--cached', '--'), git('diff', '--'),
      git('for-each-ref', '--format=%(objectname) %(refname)'),
      git('status', '--porcelain=v1', '--untracked-files=all'),
    ];
    const before = fingerprint();
    execFileSync(process.execPath, [cli, '--offline', '--no-session', '--no-extensions', '--no-skills', '--no-mcp',
      '--agent-dir', agent, '--mode', 'json', '--model', 'workflow-fixture/local',
      ...(scenario === 'default-loadout' ? [] : ['--tools', 'pibash,workflow_run']),
      '-e', join(root, 'extensions/operator-ui/index.ts'), '-e', join(root, 'extensions/pibash/index.ts'),
      '-e', join(root, 'extensions/permission-gate/index.ts'),
      '-e', join(root, 'tests/integration/fixtures/workflow-model-provider.ts'),
      prompt], { cwd, env, encoding: 'utf8', timeout: 20000, maxBuffer: 2 * 1024 * 1024 });
    const receipt = join(cwd, 'workflow-outcomes.json');
    const { results, nested, declarations } = JSON.parse(readFileSync(receipt, 'utf8'));
    rmSync(receipt);
    assert.deepEqual(results.map(({ error }) => error), errors, scenario + ' result states: ' + JSON.stringify(results));
    evidence.forEach((pattern, i) => assert.match(JSON.stringify(results[i].content), pattern, scenario));
    assert.equal(nested.length, commands.length, scenario);
    nested.forEach(({ parent, command }, i) => {
      assert.match(parent, /^fixture-/);
      assert.ok(command.includes("'" + commands[i] + "'"), scenario);
    });
    assert.equal(declarations.length, errors.length + 1, scenario);
    assert.ok(declarations.every((names) => names.includes('workflow_run') === (scenario !== 'default-loadout')),
      scenario + JSON.stringify(declarations));
    assert.deepEqual(fingerprint(), before, scenario + ' changed the fixture');
  }
  console.log(JSON.stringify({ cases: cases.length, nestedChecks: 6, denied: 1, unsupported: 1,
    noWorkflow: 2, unchangedRepositories: cases.length, providerRequests: 0 }));
} finally {
  rmSync(work, { recursive: true, force: true });
}
