import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = resolve(process.argv[2] ?? join(root, 'node_modules/@earendil-works/pi-coding-agent/dist/cli.js'));
const work = mkdtempSync(join(tmpdir(), 'pi-workflow-model-smoke-'));
const cwd = join(work, 'project');
const home = join(work, 'home');
const agent = join(work, 'agent');
const node = process.execPath;
try {
  for (const dir of [cwd, home, agent]) mkdirSync(dir);
  const env = { HOME: home, PATH: process.env.PATH, TMPDIR: work, TERM: 'dumb', PI_OFFLINE: '1', PI_SKIP_VERSION_CHECK: '1' };
  execFileSync('git', ['init', '-q'], { cwd, env });
  writeFileSync(join(cwd, 'untracked.txt'), 'fixture only\n');
  execFileSync(node, [cli, '--offline', '--no-session', '--no-extensions', '--no-skills', '--no-mcp',
    '--agent-dir', agent, '--mode', 'json', '--model', 'workflow-fixture/local', '--tools', 'pibash,workflow_run',
    '-e', join(root, 'extensions/operator-ui/index.ts'), '-e', join(root, 'extensions/pibash/index.ts'),
    '-e', join(root, 'extensions/permission-gate/index.ts'),
    '-e', join(root, 'tests/integration/fixtures/workflow-model-provider.ts'),
    'Inspect the fixture changes.'], { cwd, env, encoding: 'utf8', timeout: 20000, maxBuffer: 2 * 1024 * 1024 });
  const output = JSON.parse(readFileSync(join(cwd, 'workflow-outcomes.json'), 'utf8'));
  assert.equal(output.nested.length, 2, JSON.stringify(output));
  assert.ok(output.nested.every(({ parent }) => parent.startsWith('fixture-')));
  assert.equal(output.results[0].error, false, JSON.stringify(output));
  assert.match(JSON.stringify(output.results[0].content), /1 changed paths/);
  assert.equal(output.results[1].error, true);
  assert.match(JSON.stringify(output.results[1].content), /Fixture permission denial/);
  console.log(JSON.stringify({ nestedChecks: 2, completed: 1, blocked: 1, providerRequests: 0 }));
} finally {
  rmSync(work, { recursive: true, force: true });
}
