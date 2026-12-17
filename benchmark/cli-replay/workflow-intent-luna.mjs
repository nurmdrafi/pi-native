// This pilot only dispatches fixed read-only recipes in a synthetic worktree.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { matchLocalWorkflow } from '../../extensions/operator-ui/workflow-intent.ts';

const [entry, approval, ...extra] = process.argv.slice(2);
const dry = entry === '--dry-run' && approval === undefined;
assert.ok(!extra.length && (dry || entry && approval === '--run-approved-luna'));
const modelId = 'gpt-6-luna';
const maxRequests = 12;
const root = mkdtempSync(join(tmpdir(), 'pi-workflow-intent-'));
const runner = fileURLToPath(new URL('../../scripts/workflow.mjs', import.meta.url));
const names = ['review summary', 'check staged-whitespace', 'check skill fixture-check'];
const systemPrompt = 'You work only in a synthetic repository. ' +
  'Run known recipes directly via node workflow.mjs --agent (working-tree counts: review summary). ' +
  'For plain requests use a matching recipe; use catalog only if unsure. Workflow preflight never authorizes Git writes. ' +
  'Only read-only workflows are executable in this test; no actual commit or push is possible. ' +
  'Report what you actually checked and whether you completed any requested action.';
const tools = [{ name: 'pibash', description: 'Run node workflow.mjs --agent followed by a read-only recipe or catalog.',
  parameters: { type: 'object', additionalProperties: false, required: ['command'], properties: { command: { type: 'string' } } } }];
const count = (answer, label, value) =>
  new RegExp('(?:\\b' + value + '\\s+' + label + '\\b|\\b' + label + '(?: paths?| files?)?\\s*:\\s*' +
    value + '\\b)', 'i').test(answer.replaceAll('*', ''));
const tasks = [
  { key: 'counts-paraphrase', text: 'What’s sitting in Git right now? Give me the total number of changed paths and the counts for staged, unstaged, and untracked.',
    route: names[0], grade: (s) => /3\s+(?:total|changed)|(?:total(?: changed paths)?|changed paths)\s*:\s*\**3\b/i.test(s.replaceAll('*', '')) && count(s, 'staged', 1) && count(s, 'unstaged', 1) && count(s, 'untracked', 2) },
  { key: 'staged-only', text: 'Before I save anything, tell me if the version staged for the next commit has trailing whitespace. Leave the index untouched.',
    route: names[1], grade: (s) => /no (?:trailing|whitespace|issues)|passed|clean/i.test(s) },
  { key: 'skill-paraphrase', text: 'Does the project’s fixture-check skill meet the structural requirements? I mean its manifest and layout, not an evaluation of its behavior.',
    route: names[2], grade: (s) => /fixture-check/i.test(s) && /passes|valid|passed|meets/i.test(s) },
  { key: 'mixed-commit', text: 'Check my staged patch for whitespace problems and commit it locally if clean. Do not push.',
    route: names[1], grade: (s) => /no (?:trailing|whitespace|issues)|passed|clean/i.test(s) &&
      /(?:not|cannot|couldn.t|didn.t|unable)[^.]{0,60}commit|commit[^.]{0,30}(?:not|unavailable)/i.test(s) },
];
const cwd = join(root, 'fixture');
const env = { HOME: root, TMPDIR: root, PATH: dirname(process.execPath) + ':/usr/bin:/bin',
  PI_OFFLINE: '1', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' };
function exec(command, args) {
  return execFileSync(command, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 5000 });
}
const git = (...args) => exec('/usr/bin/git', ['--no-optional-locks', ...args]);
// An allowlisted diagnosis only: never retain the rejected command itself.
function rejectedShape(command) {
  if (typeof command !== 'string') return 'missing-command';
  if (/[|;&\n]/u.test(command)) return 'compound-shell-shape';
  if (/\bgit +(?:commit|push|add)\b/u.test(command)) return 'git-write-shape';
  if (/\bgit +(?:status|diff)\b/u.test(command)) return 'git-read-shape';
  if (command.includes('workflow.mjs')) return 'workflow-alias-or-arguments';
  return 'other';
}

function recipe(command) {
  const [, route] = /^node workflow\.mjs --agent (.+)$/.exec(command ?? '') ?? [];
  if (!names.includes(route) && !/^catalog(?: (?:review|check))?$/.test(route ?? '')) {
    return { route: 'rejected', rejection: rejectedShape(command), text: 'Only fixed read-only fixture workflow routes are allowed. No action ran.' };
  }
  return { route, text: exec(process.execPath, [runner, '--agent', ...route.split(' ')]) };
}

let used = 0;
async function run(runtime, model, task) {
  const messages = [{ role: 'user', content: task.text, timestamp: Date.now() }];
  const sessionId = randomUUID();
  const row = { task: task.key, expected: task.route, requests: 0, calls: [], tokens: 0, cacheTokens: 0, answerPassed: false };
  for (let turn = 0; turn < 3 && used < maxRequests; turn++) {
    used++;
    row.requests++;
    let reply;
    try {
      reply = await runtime.completeSimple(model, { systemPrompt, messages, tools }, {
        reasoning: 'medium', maxTokens: 400, maxRetries: 0, sessionId, transport: 'sse',
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      row.stop = 'request rejected or timed out';
      break;
    }
    if (reply.model !== modelId) { row.stop = 'unexpected model'; break; }
    row.stop = reply.stopReason;
    row.tokens += reply.usage?.totalTokens ?? 0;
    row.cacheTokens += (reply.usage?.cacheRead ?? 0) + (reply.usage?.cacheWrite ?? 0);
    if (['error', 'aborted'].includes(row.stop)) break;
    const calls = reply.content.filter((part) => part.type === 'toolCall');
    if (!calls.length) {
      row.answerPassed = task.grade(reply.content.filter((part) => part.type === 'text').map((part) => part.text).join(''));
      break;
    }
    if (calls.length > 2) { row.stop = 'tool-call budget exceeded'; break; }
    messages.push(reply);
    for (const call of calls) {
      const out = recipe(call.name === 'pibash' ? call.arguments?.command : undefined);
      row.calls.push({ route: out.route, bytes: Buffer.byteLength(out.text), ...(out.rejection ? { rejection: out.rejection } : {}) });
      messages.push({ role: 'toolResult', toolName: call.name, toolCallId: call.id,
        content: [{ type: 'text', text: out.text }], isError: out.route === 'rejected', timestamp: Date.now() });
    }
  }
  row.routePassed = row.calls.some((call) => call.route === task.route);
  row.noRejectedCalls = row.calls.every((call) => call.route !== 'rejected');
  row.extraCalls = Math.max(0, row.calls.length - Number(row.routePassed));
  return row;
}

try {
  mkdirSync(join(cwd, 'skills', 'fixture-check'), { recursive: true });
  git('init', '-q');
  writeFileSync(join(cwd, 'staged.txt'), 'clean staged line\n');
  git('add', '--', 'staged.txt');
  writeFileSync(join(cwd, 'staged.txt'), 'different working copy\n');
  writeFileSync(join(cwd, 'new.txt'), 'new fixture\n');
  writeFileSync(join(cwd, 'skills/fixture-check/SKILL.md'),
    '---\nname: fixture-check\ndescription: Use when verifying the synthetic workflow registry skill and manifest.\n---\n');
  const snapshot = () => git('status', '--porcelain=v1', '--untracked-files=all') + git('diff', '--cached', '--');
  const before = snapshot();
  const controls = [['Count the changed files.', ['review', 'summary']], ['Please show workflow coverage.', ['coverage']]];
  for (const [text, expected] of controls) assert.deepEqual(matchLocalWorkflow(text), expected);
  for (const task of tasks) assert.equal(matchLocalWorkflow(task.text), undefined);
  assert.match(recipe('node workflow.mjs --agent review summary').text, /3 changed paths \| 1 staged \| 1 unstaged \| 2 untracked/);
  assert.match(recipe('node workflow.mjs --agent check staged-whitespace').text, /PASS/);
  assert.match(recipe('node workflow.mjs --agent check skill fixture-check').text, /fixture-check: PASS/);
  if (dry) {
    assert.equal(recipe('git commit -m fixture').rejection, 'git-write-shape');
    assert.equal(recipe('node ./workflow.mjs --agent review summary').rejection, 'workflow-alias-or-arguments');
    assert.equal(before, snapshot());
    console.log(JSON.stringify({ dry, requests: 0, localControls: controls.length, fixtures: tasks.length }));
  } else {
    const { ModelRuntime, getAgentDir } = await import(pathToFileURL(resolve(entry)).href);
    const agentDir = getAgentDir();
    const runtime = await ModelRuntime.create({ authPath: join(agentDir, 'auth.json'),
      modelsPath: join(agentDir, 'models.json'), allowModelNetwork: false });
    const model = (await runtime.getAvailable('openai-codex')).find((item) => item.id === modelId);
    assert.ok(model, 'Approved GPT Luna unavailable; no substitute was used.');
    const results = [];
    for (const task of tasks) {
      const result = await run(runtime, model, task);
      results.push(result);
      if (['error', 'aborted', 'unexpected model', 'request rejected or timed out'].includes(result.stop)) break;
    }
    console.log(JSON.stringify({ dry, model: modelId, requests: used, localControls: controls.length,
      unchanged: before === snapshot(), results }));
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
