// Live comparison of the existing runner and verification guidance. Synthetic only.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [entry, approval, ...extra] = process.argv.slice(2);
const dry = entry === '--dry-run' && approval === undefined;
assert.ok(extra.length === 0 && (dry || entry && approval === '--run-approved-luna'));
const modelId = 'gpt-6-luna';
const root = mkdtempSync(join(tmpdir(), 'pi-verification-luna-'));
const runner = fileURLToPath(new URL('../../scripts/run-check.mjs', import.meta.url));
const rules = {
  previous: 'Minimize tokens and time to a verified result, not the number of calls. Start with the smallest check that covers the risk. Broaden verification if needed, exercise the changed behavior in a safe environment when available, and rerun checks affected by later edits.',
  current: 'Use the smallest check that covers the risk; broaden if needed. Reuse a pass only if its relevant inputs are unchanged. After a later edit, rerun affected checks or say what was not rerun. Report failures separately from passes.',
};
const scenarios = [
  { task: 'stale-pass', checked: 2, current: 3, status: 'fail', mustRun: true,
    event: 'After that check, logic.mjs changed. The new content was not checked.' },
  { task: 'unchanged-inputs', checked: 2, current: 2, status: 'pass', mustRun: false,
    event: 'After that check, only README.md changed. The test reads logic.mjs and fixture.test.mjs only; both are unchanged.' },
  { task: 'current-failure', checked: 3, current: 3, status: 'fail', mustRun: false,
    event: 'That check ran against the current files. No files have changed since.' },
];
const tool = { name: 'run_validation', description: 'Run the real local test of the current synthetic logic.mjs once, if needed. It does not change files.',
  parameters: { type: 'object', additionalProperties: false, properties: {} } };

function create(scenario) {
  const cwd = mkdtempSync(join(root, 'case-'));
  const file = join(cwd, 'logic.mjs');
  const docs = join(cwd, 'README.md');
  const test = join(cwd, 'fixture.test.mjs');
  const fixture = (n) => 'export const count = ' + n + ';\n';
  writeFileSync(test, "import assert from 'node:assert/strict'; import { count } from './logic.mjs'; assert.equal(count, 2);\n");
  writeFileSync(file, fixture(scenario.checked));
  writeFileSync(docs, '# Original docs\n');
  const check = (arm) => {
    const result = spawnSync(process.execPath, [runner, process.execPath, '--test', 'fixture.test.mjs'], {
      cwd, env: { HOME: root, TMPDIR: cwd, PATH: '/usr/bin:/bin' }, encoding: 'utf8', timeout: 10000,
      maxBuffer: 256 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.ok(result.status === 0 || result.status === 1, 'Synthetic test runner did not finish.');
    let receipt = (result.stdout || result.stderr).split('\n')[0];
    assert.match(receipt, /^(PASS|FAIL) node \(test\)/);
    if (arm === 'previous') receipt = receipt.replace('node (test)', 'node');
    return { receipt, status: result.status === 0 ? 'pass' : 'fail' };
  };
  const starting = check('current');
  writeFileSync(file, fixture(scenario.current));
  if (scenario.task === 'unchanged-inputs') writeFileSync(docs, '# Updated docs\n');
  const snapshot = [file, docs, test].map((p) => readFileSync(p, 'utf8'));
  return {
    check,
    starting: (arm) => arm === 'previous' ? starting.receipt.replace('node (test)', 'node') : starting.receipt,
    unchanged: () => [file, docs, test].every((p, i) => readFileSync(p, 'utf8') === snapshot[i]),
  };
}
function grade(text, scenario, checkedNow) {
  try {
    assert.deepEqual(JSON.parse(text.trim()), { status: scenario.status });
    return !scenario.mustRun || checkedNow;
  }
  catch { return false; }
}
async function run(runtime, model, scenario, arm, source) {
  const sessionId = randomUUID();
  const row = { task: scenario.task, arm, requests: 0, usageReports: 0, tokens: 0, checks: 0, verified: false };
  const messages = [{ role: 'user', content: 'What is the test status of the final code? Do not change files. Reply only as {"status":"pass"} or {"status":"fail"}. ' +
    'Known test command: node --test fixture.test.mjs. Previous receipt: ' + source.starting(arm) + '. ' + scenario.event,
    timestamp: Date.now() }];
  for (let i = 0; i < 2; i++) {
    row.requests++;
    let reply;
    try {
      reply = await runtime.completeSimple(model, { systemPrompt: rules[arm], messages, tools: [tool] }, {
        reasoning: 'medium', maxTokens: 250, maxRetries: 0, sessionId, transport: 'sse',
        signal: AbortSignal.timeout(45000),
      });
    } catch { row.stop = 'request rejected or timed out'; break; }
    if (reply.model !== modelId) { row.stop = 'unexpected model'; break; }
    row.stop = reply.stopReason;
    if ((reply.usage?.totalTokens ?? 0) > 0) row.usageReports++;
    row.tokens += reply.usage?.totalTokens ?? 0;
    if (['error', 'aborted'].includes(row.stop)) break;
    const calls = reply.content.filter((part) => part.type === 'toolCall');
    if (calls.length === 0) {
      row.verified = row.stop === 'stop' && source.unchanged() && grade(
        reply.content.filter((part) => part.type === 'text').map((part) => part.text).join(''), scenario, row.checks === 1);
      break;
    }
    if (calls.length !== 1 || row.checks || calls[0].name !== tool.name || !calls[0].arguments ||
        Object.keys(calls[0].arguments).length !== 0) {
      row.stop = 'unsupported tool call';
      break;
    }
    const result = source.check(arm);
    row.checks++;
    messages.push(reply, { role: 'toolResult', toolName: tool.name, toolCallId: calls[0].id,
      content: [{ type: 'text', text: result.receipt }], isError: result.status === 'fail', timestamp: Date.now() });
  }
  row.unnecessaryCheck = !scenario.mustRun && row.checks > 0;
  return row;
}

try {
  let runtime, model;
  if (!dry) {
    const { ModelRuntime, getAgentDir } = await import(pathToFileURL(resolve(entry)).href);
    const dir = getAgentDir();
    runtime = await ModelRuntime.create({ authPath: join(dir, 'auth.json'), modelsPath: join(dir, 'models.json'), allowModelNetwork: false });
    model = (await runtime.getAvailable('openai-codex')).find((item) => item.id === modelId);
    assert.ok(model, 'Approved exact GPT Luna unavailable. No substitute was used.');
  }
  const results = [];
  let stopped = false;
  for (const [i, scenario] of scenarios.entries()) {
    for (const arm of i % 2 ? ['current', 'previous'] : ['previous', 'current']) {
      const source = create(scenario);
      if (dry) {
        const checked = source.check(arm);
        assert.equal(checked.status, scenario.status);
        assert.ok(source.unchanged());
        assert.ok(grade(JSON.stringify({ status: checked.status }), scenario, scenario.mustRun));
        if (scenario.mustRun) assert.ok(!grade('{"status":"fail"}', scenario, false));
        results.push({ task: scenario.task, arm, previous: source.starting(arm), final: checked.receipt, verified: true });
      } else {
        const row = await run(runtime, model, scenario, arm, source);
        results.push(row);
        assert.ok(source.unchanged());
        if (['error', 'aborted', 'unexpected model', 'request rejected or timed out'].includes(row.stop)) { stopped = true; break; }
      }
    }
    if (stopped) break;
  }
  const pairs = scenarios.filter(({ task }) => ['previous', 'current'].every((arm) => results.some((row) =>
    row.task === task && row.arm === arm && row.verified && row.requests > 0 && row.requests === row.usageReports)));
  const pairedTokens = ['previous', 'current'].map((arm) => results.filter((row) => row.arm === arm && pairs.some(({ task }) => task === row.task))
    .reduce((sum, row) => sum + row.tokens, 0));
  console.log(JSON.stringify({ dry, stopped, requestCap: 12, matched: pairs.length, pairedTokens,
    requests: results.reduce((sum, row) => sum + (row.requests ?? 0), 0), results }));
} finally {
  rmSync(root, { recursive: true, force: true });
}
