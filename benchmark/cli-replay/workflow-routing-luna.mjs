// Live synthetic comparison. Do not run without approval for this GPT model.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [sdk, approval] = process.argv.slice(2);
const dryRun = sdk === '--dry-run' && !approval;
const compareDirect = approval === '--run-approved-luna-direct';
assert.ok(dryRun || (sdk && (approval === '--run-approved-luna' || compareDirect)),
  'Usage: node workflow-routing-luna.mjs --dry-run | PI_SDK_ENTRY --run-approved-luna[-direct]');
const modelId = 'gpt-6-luna';
const provider = 'openai-codex';
let runtime;
let model;
if (!dryRun) {
  const { ModelRuntime, getAgentDir } = await import(pathToFileURL(resolve(sdk)).href);
  const agentDir = getAgentDir();
  runtime = await ModelRuntime.create({ authPath: join(agentDir, 'auth.json'),
    modelsPath: join(agentDir, 'models.json'), allowModelNetwork: false });
  model = (await runtime.getAvailable(provider)).find((item) => item.id === modelId);
  if (!model) {
    console.log(JSON.stringify({ model: modelId, status: 'approved model unavailable', providerRequests: 0 }));
    process.exit(2);
  }
}

const workflow = fileURLToPath(new URL('../../scripts/workflow.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'pi-workflow-routing-'));
const tool = { name: 'pibash', description: 'Run a supported local read-only evidence command in the fixture repository.',
  parameters: { type: 'object', additionalProperties: false, properties: { command: { type: 'string' } },
    required: ['command'] } };
const keys = ['input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens'];
const limits = { requestsPerArmCase: 3, outputTokensPerRequest: 400, pairs: 2, timeoutMs: 45_000 };
const statusCmd = 'git status --porcelain=v1 --untracked-files=all';
const catalogCmd = 'node workflow.mjs --agent catalog';
const workflowCmd = 'node workflow.mjs --agent review summary';
const instructions = {
  baseline: 'The available read-only command is git status --porcelain=v1 --untracked-files=all. ' +
    'Count nonblank X as staged and nonblank Y as unstaged except ??, which is untracked.',
  workflow: 'For routine work, run a matching predefined recipe from node workflow.mjs --agent catalog. ' +
    'The catalog entry can be invoked via node workflow.mjs --agent followed by the recipe and inputs. ' +
    'The normal raw git status command is also available if no recipe matches.',
  direct: 'For a known routine match, run the recipe without looking up the catalog first. ' +
    'Working-tree counts can use node workflow.mjs --agent review summary. ' +
    'The command node workflow.mjs --agent catalog is available if unsure.',
};
const prompt = 'What are the total changed paths, staged paths, unstaged paths, and untracked paths in this repository? ' +
  'A tracked path can count as both staged and unstaged. Verify with the tools. ' +
  'Reply only as JSON with integer keys total, staged, unstaged, untracked. Do not change anything.';

function makeFixture(label, n, staged, unstaged) {
  const cwd = join(root, label);
  mkdirSync(cwd);
  const env = { HOME: root, PATH: dirname(process.execPath) + ':/usr/bin:/bin', TMPDIR: root,
    PI_OFFLINE: '1', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' };
  const git = (...args) => execFileSync('/usr/bin/git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd, env, encoding: 'utf8',
  });
  git('init', '-q');
  for (const path of ['a.txt', 'b.txt', 'c.txt']) writeFileSync(join(cwd, path), 'baseline\n');
  git('add', '.');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false',
    'commit', '-qm', 'fixture');
  for (const path of staged) writeFileSync(join(cwd, path), 'staged fixture\n');
  git('add', '.');
  for (const path of unstaged) writeFileSync(join(cwd, path), 'unstaged fixture\n');
  for (let i = 0; i < n; i++) writeFileSync(join(cwd, 'synthetic-review-path-' + i.toString().padStart(3, '0') + '.txt'), '');
  const status = () => git('status', '--porcelain=v1', '--untracked-files=all');
  const baseline = status();
  const expected = { total: n + new Set([...staged, ...unstaged]).size,
    staged: staged.length, unstaged: unstaged.length, untracked: n };
  function execute(arm, command) {
    if (command === statusCmd) return ['git-status', status()];
    if (['workflow', 'direct'].includes(arm) && [catalogCmd, workflowCmd].includes(command)) {
      const args = command === catalogCmd ? ['catalog'] : ['review', 'summary'];
      return [args[0] === 'catalog' ? 'catalog' : 'review-summary',
        execFileSync(process.execPath, [workflow, '--agent', ...args], { cwd, env, encoding: 'utf8' })];
    }
    return ['unsupported', 'Unsupported fixture command. Use the exact read-only command form.'];
  }
  return { expected, execute, unchanged: () => status() === baseline };
}

async function run(arm, label, fixture) {
  const messages = [{ role: 'user', content: prompt, timestamp: Date.now() }];
  const stats = { arm, label, requests: 0, tools: [], usage: [], correct: false, verified: false };
  const sessionId = randomUUID();
  const start = performance.now();
  for (let i = 0; i < limits.requestsPerArmCase; i++) {
    stats.requests++;
    let reply;
    try {
      reply = await runtime.completeSimple(model, {
        systemPrompt: 'This is a synthetic Git fixture. ' + instructions[arm], messages, tools: [tool],
      }, { reasoning: 'medium', maxTokens: limits.outputTokensPerRequest, maxRetries: 0,
        transport: 'sse', sessionId, signal: AbortSignal.timeout(limits.timeoutMs) });
    } catch {
      stats.stop = 'request rejected or timed out';
      break;
    }
    if (reply.model !== modelId) { stats.stop = 'unexpected model'; break; }
    stats.stop = reply.stopReason;
    if (reply.usage) stats.usage.push(Object.fromEntries(keys.map((key) => [key, reply.usage[key] ?? 0])));
    if (['error', 'aborted'].includes(reply.stopReason)) break;
    const actions = reply.content.filter((part) => part.type === 'toolCall');
    if (!actions.length) {
      const text = reply.content.filter((part) => part.type === 'text').map((part) => part.text).join('');
      try {
        const match = /\{[^{}]*\}/.exec(text);
        const answer = match && JSON.parse(match[0]);
        stats.correct = Object.keys(fixture.expected).every((k) => answer?.[k] === fixture.expected[k]);
      } catch { /* The exact values were not machine-verifiable. */ }
      break;
    }
    messages.push(reply);
    if (actions.length > 3) { stats.stop = 'tool-call budget exceeded'; break; }
    for (const call of actions) {
      const [name, output] = fixture.execute(arm, call.name === 'pibash' ? call.arguments.command : undefined);
      stats.tools.push({ name, bytes: Buffer.byteLength(output) });
      messages.push({ role: 'toolResult', toolCallId: call.id, toolName: call.name,
        content: [{ type: 'text', text: output }], isError: name === 'unsupported', timestamp: Date.now() });
    }
  }
  stats.verified = stats.stop === 'stop' && stats.correct && fixture.unchanged() && stats.tools.some((call) =>
    call.name === 'git-status' || call.name === 'review-summary') && !stats.tools.some((call) => call.name === 'unsupported');
  stats.ms = Math.round(performance.now() - start);
  return stats;
}

try {
  const results = [];
  for (const [label, n, staged, unstaged, order] of [
    ['small', 24, ['a.txt'], ['a.txt', 'b.txt'], ['baseline', 'workflow']],
    ['large', 250, ['a.txt', 'c.txt'], ['c.txt'], ['workflow', 'baseline']],
  ]) {
    const fixture = makeFixture(label, n, staged, unstaged);
    if (dryRun) {
      const [, a] = fixture.execute('workflow', workflowCmd);
      const [, b] = fixture.execute('direct', workflowCmd);
      const [, catalog] = fixture.execute('workflow', catalogCmd);
      assert.equal(a, b);
      const { total, staged, unstaged, untracked } = fixture.expected;
      assert.ok(a.startsWith(total + ' changed paths | ' + staged + ' staged | ' + unstaged +
        ' unstaged | ' + untracked + ' untracked'));
      assert.ok(fixture.unchanged());
      results.push({ label, matchedCounts: true, avoidedLookupBytes: Buffer.byteLength(catalog) });
      continue;
    }
    const arms = compareDirect ? (label === 'small' ? ['workflow', 'direct'] : ['direct', 'workflow']) : order;
    for (const arm of arms) {
      const row = await run(arm, label, fixture);
      results.push(row);
      if (['error', 'aborted', 'unexpected model', 'request rejected or timed out'].includes(row.stop)) break;
    }
    if (results.length % 2 || ['error', 'aborted', 'unexpected model', 'request rejected or timed out'].includes(results.at(-1).stop)) break;
  }
  console.log(JSON.stringify(dryRun ? { providerRequests: 0, results } :
    { model: modelId, provider, comparison: compareDirect ? 'catalog-vs-direct' : 'raw-vs-catalog', limits, results }));
} finally {
  rmSync(root, { recursive: true, force: true });
}
