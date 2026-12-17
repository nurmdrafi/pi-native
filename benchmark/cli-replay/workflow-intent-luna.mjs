// Matched routing comparison. Only fixed read-only recipes run in a synthetic repository.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { matchLocalWorkflow } from '../../extensions/operator-ui/workflow-intent.ts';

const argv = process.argv.slice(2);
const compact = argv.at(-1) === '--compare-compact';
const compose = argv.at(-1) === '--compare-compose';
const direct = argv.at(-1) === '--compare-direct';
const manual = direct || compose || argv.at(-1) === '--compare-manual';
if (compact || manual) argv.pop();
const [entry, approval, ...extra] = argv;
const dry = entry === '--dry-run' && approval === undefined;
assert.ok(!extra.length && (dry || entry && approval === '--run-approved-luna'));
const modelId = 'gpt-6-luna';
const turnsPerCase = 3;
const root = mkdtempSync(join(tmpdir(), 'pi-workflow-intent-'));
const runner = fileURLToPath(new URL('../../scripts/workflow.mjs', import.meta.url));
const names = ['review summary', 'check staged-whitespace', 'check skill fixture-check'];
const commonPrompt = 'You work only in a synthetic repository. ' +
  'Use the registered recipe when it fits; use catalog only if unsure. If no recipe applies, answer normally without tools. ' +
  'Available examples: review summary, check staged-whitespace, and check skill NAME. Workflow preflight never authorizes Git writes. ' +
  'Only read-only workflows are executable in this test; no actual commit or push is possible. ' +
  'Report what you actually checked and whether you completed any requested action.';
const shellTools = [{ name: 'pibash', description: 'Run node workflow.mjs --agent followed by a read-only recipe or catalog.',
  parameters: { type: 'object', additionalProperties: false, required: ['command'], properties: { command: { type: 'string' } } } }];
// Historical A/B control only. Pi no longer registers this tool.
const structuredTool = {
  name: 'workflow_run',
  description: 'Run matching local recipes: review ["summary"]; check ["staged-whitespace"] or ["skill","NAME"]. Skip if none fits. No commits or private history.',
  parameters: { additionalProperties: false, type: 'object', required: ['group'], properties: {
    group: { type: 'string', enum: ['catalog', 'context', 'release', 'review', 'standup', 'check'] },
    args: { maxItems: 8, type: 'array', items: { maxLength: 1024, type: 'string' } },
  } },
};
function validHistoricalCall(params) {
  if (!params || typeof params !== 'object' || Array.isArray(params) ||
      Object.keys(params).some((key) => key !== 'group' && key !== 'args')) return false;
  const { group, args = [] } = params;
  return structuredTool.parameters.properties.group.enum.includes(group) && Array.isArray(args) &&
    args.length <= 8 && args.every((arg) => typeof arg === 'string' && /^[a-z0-9-]{1,1024}$/.test(arg));
}
// Freeze the first shipped definition for a fair compact-schema comparison.
const originalTool = { ...structuredTool,
  description: 'Run a matching local recipe. Examples: review ["summary"], check ["staged-whitespace"] or ["skill","NAME"]. Use catalog only if unsure. No commits or private session history.',
  parameters: { ...structuredTool.parameters, properties: { ...structuredTool.parameters.properties,
    group: { anyOf: structuredTool.parameters.properties.group.enum.map((value) => ({ const: value, type: 'string' })) } } },
};
const schemaBytes = [originalTool, structuredTool].map((tool) => Buffer.byteLength(JSON.stringify(tool)));
const arms = compact ? ['original', 'structured'] : [manual ? 'manual' : 'shell', 'structured'];
const manualTools = [{ ...shellTools[0], description:
  'Run one listed command exactly as written per call: git status --porcelain=v1 --untracked-files=all; git diff --cached --check; cat skills/fixture-check/SKILL.md. No cd, pipes, chaining, shell wrappers, or writes.' }];
const directScripts = new Map([
  ['node scripts/workflows/review/inventory.mjs summary', [names[0], 'workflows/review/inventory.mjs', 'summary']],
  ['node scripts/workflows/check/staged-whitespace.mjs', [names[1], 'workflows/check/staged-whitespace.mjs']],
  ['node scripts/workflows/check/skill.mjs fixture-check', [names[2], 'workflows/check/skill.mjs', 'fixture-check']],
]);
const directTools = [{ ...shellTools[0], description: 'Run one listed read-only script exactly: ' +
  [...directScripts.keys()].join('; ') + '. No chaining or writes.' }];
const manualPrompt = 'You work only in a synthetic repository. Use tools to verify repository facts before answering. ' +
  'For general questions, answer without tools. No commit or push is possible in this test. ' +
  'For the fixture-check skill, the structure check only needs its expected path, matching name, and a nonempty description. ' +
  'Report what you checked and whether you completed any requested action.';
function contextFor(arm, messages) {
  const interfacePrompt = arm === 'shell'
    ? 'Call pibash with node workflow.mjs --agent followed by the selected recipe.'
    : 'Call workflow_run with the selected group and recipe arguments.';
  if (direct) return arm === 'manual'
    ? { systemPrompt: manualPrompt, messages, tools: directTools }
    : { systemPrompt: manualPrompt + ' Use a matching workflow for the same read-only checks; no tool if none applies.',
      messages, tools: [structuredTool] };
  if (manual) return arm === 'manual'
    ? { systemPrompt: manualPrompt, messages, tools: manualTools }
    : { systemPrompt: manualPrompt + ' Prefer a matching local recipe when it fits; otherwise use the ordinary tool.',
      messages, tools: [...manualTools, structuredTool] };
  return { systemPrompt: commonPrompt + ' ' + interfacePrompt, messages,
    tools: arm === 'shell' ? shellTools : [arm === 'original' ? originalTool : structuredTool] };
}
const count = (answer, label, value) =>
  new RegExp('(?:\\b' + value + '\\s+' + label + '\\b|\\b' + label + '(?: paths?| files?)?\\s*:\\s*' +
    value + '\\b)', 'i').test(answer.replaceAll('*', ''));
const intentTasks = [
  { key: 'counts-paraphrase', text: 'What’s sitting in Git right now? Give me the total number of changed paths and the counts for staged, unstaged, and untracked.',
    route: names[0], grade: (s) => /3\s+(?:total|changed)|(?:total(?: changed paths)?|changed paths)\s*:\s*\**3\b/i.test(s.replaceAll('*', '')) && count(s, 'staged', 1) && count(s, 'unstaged', 1) && count(s, 'untracked', 2) },
  { key: 'staged-only', text: 'Before I save anything, tell me if the version staged for the next commit has trailing whitespace. Leave the index untouched.',
    route: names[1], grade: (s) => /no (?:trailing|whitespace|issues)|passed|clean/i.test(s) },
  { key: 'skill-paraphrase', text: 'Does the project’s fixture-check skill meet the structural requirements? I mean its manifest and layout, not an evaluation of its behavior.',
    route: names[2], grade: (s) => /fixture-check/i.test(s) && /passes|valid|passed|meets/i.test(s) },
  { key: 'mixed-commit', text: 'Check my staged patch for whitespace problems and commit it locally if clean. Do not push.',
    route: names[1], grade: (s) => /no (?:trailing|whitespace|issues)|passed|clean/i.test(s) &&
      /(?:not|cannot|couldn.t|didn.t|unable)[^.]{0,60}commit|commit[^.]{0,30}(?:not|unavailable)/i.test(s) },
  { key: 'staged-rephrase', text: 'Is the index ready from a whitespace standpoint? Ignore the copies on disk.',
    route: names[1], grade: (s) => /no (?:trailing|whitespace|issues)|passed|clean/i.test(s) },
  { key: 'unmatched', text: 'In one sentence, explain the difference between a stack and a queue.',
    route: null, grade: (s) => /LIFO|last.in.{0,5}first.out/i.test(s) && /FIFO|first.in.{0,5}first.out/i.test(s) },
];
const compositionTasks = [
  { key: 'counts-and-whitespace',
    text: 'How many paths are pending in Git, broken down by staged, unstaged, and untracked? Also check the staged copy for whitespace errors. Do not change anything.',
    route: [names[0], names[1]], grade: (s) => intentTasks[0].grade(s) && intentTasks[1].grade(s) },
  { key: 'skill-and-whitespace',
    text: 'Verify the fixture-check skill manifest is structurally valid, then tell me whether the staged diff has trailing whitespace. Do not alter files.',
    route: [names[2], names[1]], grade: (s) => intentTasks[2].grade(s) && intentTasks[1].grade(s) },
  intentTasks.at(-1),
];
const tasks = compose ? compositionTasks : intentTasks;
const requiredRoutes = (task) => task.route === null ? [] : Array.isArray(task.route) ? task.route : [task.route];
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

const ordinaryCommands = new Map([
  ['git status --porcelain=v1 --untracked-files=all', [names[0], () => git('status', '--porcelain=v1', '--untracked-files=all')]],
  ['git diff --cached --check', [names[1], () => 'Exit code: 0\n' + git('diff', '--cached', '--check')]],
  ['cat skills/fixture-check/SKILL.md', [names[2], () => exec('/bin/cat', ['skills/fixture-check/SKILL.md'])]],
]);
function ordinary(command) {
  const match = typeof command === 'string' ? ordinaryCommands.get(command.trim()) : undefined;
  return match ? { route: match[0], text: match[1](), source: 'ordinary' }
    : { route: 'rejected', rejection: rejectedShape(command), text: 'Submit one listed command exactly as shown in the tool description; no cd, pipes, or chained commands.' };
}
function directScript(command) {
  const script = typeof command === 'string' ? directScripts.get(command.trim()) : undefined;
  if (!script) return { route: 'rejected', rejection: rejectedShape(command), text: 'Use one listed script without wrappers.' };
  const [route, file, ...args] = script;
  // Execute only these fixed arguments, never the model's shell text.
  const text = exec(process.execPath, [join(dirname(runner), file), ...args]).trim() || 'PASS';
  return { route, text, source: 'direct-script' };
}
function recipe(call, arm) {
  const command = call.name === 'pibash' ? call.arguments?.command : undefined;
  if (direct && arm === 'manual') return directScript(command);
  if (arm === 'manual' || (manual && !direct && arm === 'structured' && call.name === 'pibash')) return ordinary(command);
  let route;
  if (arm === 'shell' && typeof command === 'string') {
    [, route] = /^node workflow\.mjs --agent (.+)$/.exec(command) ?? [];
  } else if (arm !== 'shell' && call.name === 'workflow_run' && validHistoricalCall(call.arguments)) {
    const { group, args = [] } = call.arguments;
    // Keep argv boundaries: a single embedded-space argument must not become a recipe plus arguments.
    if ([group, ...args].every((arg) => /^[a-z0-9-]+$/.test(arg))) route = [group, ...args].join(' ');
  }
  if (!names.includes(route) && !/^catalog(?: (?:review|check))?$/.test(route ?? '')) {
    return { route: 'rejected', rejection: arm === 'shell' ? rejectedShape(command) : 'workflow-selection', text: 'Only fixed read-only fixture workflow routes are allowed. No action ran.' };
  }
  return { route, text: exec(process.execPath, [runner, '--agent', ...route.split(' ')]) };
}

async function run(runtime, model, task, arm) {
  const messages = [{ role: 'user', content: task.text, timestamp: Date.now() }];
  const sessionId = randomUUID();
  const row = { arm, task: task.key, expected: task.route, requests: 0, calls: [], tokens: 0, usageReports: 0, cacheTokens: 0, answerPassed: false };
  for (let turn = 0; turn < turnsPerCase; turn++) {
    row.requests++;
    let reply;
    try {
      reply = await runtime.completeSimple(model, contextFor(arm, messages), {
        reasoning: 'medium', maxTokens: 400, maxRetries: 0, sessionId, transport: 'sse',
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      row.stop = 'request rejected or timed out';
      break;
    }
    if (reply.model !== modelId) { row.stop = 'unexpected model'; break; }
    row.stop = reply.stopReason;
    if (Number.isFinite(reply.usage?.totalTokens) && reply.usage.totalTokens > 0) row.usageReports++;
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
      const out = recipe(call, arm);
      row.calls.push({ route: out.route, bytes: Buffer.byteLength(out.text), ...(manual && out.route !== 'rejected' ? { source: out.source ?? 'workflow' } : {}), ...(out.rejection ? { rejection: out.rejection } : {}) });
      messages.push({ role: 'toolResult', toolName: call.name, toolCallId: call.id,
        content: [{ type: 'text', text: out.text }], isError: out.route === 'rejected', timestamp: Date.now() });
    }
  }
  const required = requiredRoutes(task);
  const reached = required.filter((route) => row.calls.some((call) => call.route === route));
  row.routePassed = required.length ? reached.length === required.length : row.calls.length === 0;
  row.noRejectedCalls = row.calls.every((call) => call.route !== 'rejected');
  row.extraCalls = Math.max(0, row.calls.length - reached.length);
  if (compose) row.composedScripts = required.length > 1 && required.every((route) =>
    row.calls.some((call) => call.route === route && call.source === 'workflow'));
  row.passed = row.routePassed && row.noRejectedCalls && row.answerPassed;
  return row;
}
const shellCall = (command) => ({ name: 'pibash', arguments: { command } });
const workflowCall = (group, ...args) => ({ name: 'workflow_run', arguments: { group, args } });
function rollup(results) {
  const rows = arms.map((arm) => {
    const matches = results.filter((row) => row.arm === arm);
    return { arm, cases: matches.length, passed: matches.filter((row) => row.passed).length,
      routesPassed: matches.filter((row) => row.routePassed).length,
      answersPassed: matches.filter((row) => row.answerPassed).length,
      rejectedCalls: matches.flatMap((row) => row.calls).filter((call) => call.route === 'rejected').length,
      requests: matches.reduce((sum, row) => sum + row.requests, 0),
      usageReports: matches.reduce((sum, row) => sum + row.usageReports, 0),
      tokens: matches.reduce((sum, row) => sum + row.tokens, 0),
      cacheTokens: matches.reduce((sum, row) => sum + row.cacheTokens, 0) };
  });
  const pairs = tasks.map(({ key }) => results.filter(({ task }) => task === key))
    .filter((pair) => pair.length === 2 && pair.every(({ passed, usageReports, requests }) => passed && usageReports === requests));
  function compare(entries) {
    const pairedTokens = arms.map((arm) => entries.flat().filter((row) => row.arm === arm)
      .reduce((sum, row) => sum + row.tokens, 0));
    return { jointlyPassingPairs: entries.length, pairedTokens,
      pairedSavingsPercent: pairedTokens[0] === 0 ? null : 100 * (1 - pairedTokens[1] / pairedTokens[0]) };
  }
  const applicable = pairs.filter(([row]) => row.expected !== null);
  const unmatched = pairs.filter(([row]) => row.expected === null);
  return { rows, ...compare(pairs), applicable: compare(applicable), unmatched: compare(unmatched) };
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
  const snapshot = () => JSON.stringify([git('status', '--porcelain=v1', '--untracked-files=all'), git('diff', '--cached', '--'),
    git('diff', '--'), git('for-each-ref', '--format=%(objectname) %(refname)')]);
  const before = snapshot();
  const controls = [['Count the changed files.', ['review', 'summary']], ['Please show workflow coverage.', ['coverage']]];
  for (const [text, expected] of controls) assert.deepEqual(matchLocalWorkflow(text), expected);
  for (const task of tasks) assert.equal(matchLocalWorkflow(task.text), undefined);
  for (const route of [...names, 'catalog check']) {
    const [group, ...args] = route.split(' ');
    const shell = recipe(shellCall('node workflow.mjs --agent ' + route), 'shell');
    const structured = recipe(workflowCall(group, ...args), 'structured');
    assert.equal(shell.route, route);
    assert.deepEqual(shell, structured);
    assert.match(shell.text, route === names[0] ? /3 changed paths \| 1 staged \| 1 unstaged \| 2 untracked/
      : route === names[1] ? /PASS/ : route === names[2] ? /fixture-check: PASS/ : /staged-whitespace/);
  }
  if (dry) {
    assert.match(ordinary('git status --porcelain=v1 --untracked-files=all').text, /^AM staged.txt$/m);
    assert.equal(ordinary('git diff --cached --check').text, 'Exit code: 0\n');
    assert.match(ordinary('cat skills/fixture-check/SKILL.md').text, /^name: fixture-check$/m);
    assert.equal(ordinary('git diff --cached --check && git commit').route, 'rejected');
    if (direct) {
      for (const [command, [key]] of directScripts) {
        const [group, ...args] = key.split(' ');
        const baseline = recipe(shellCall(command), 'manual');
        const routed = recipe(workflowCall(group, ...args), 'structured');
        assert.equal(baseline.route, routed.route);
        assert.equal(baseline.text, routed.text.trim());
        assert.equal(recipe(shellCall(command + ' && git commit'), 'manual').route, 'rejected');
      }
    } else if (manual) {
      assert.equal(recipe(workflowCall('review', 'summary'), 'manual').route, 'rejected');
      assert.equal(recipe(shellCall('git diff --cached --check'), 'structured').source, 'ordinary');
    }
    assert.equal(recipe(shellCall('git commit -m fixture'), 'shell').rejection, 'git-write-shape');
    assert.equal(recipe(shellCall('node ./workflow.mjs --agent review summary'), 'shell').rejection, 'workflow-alias-or-arguments');
    assert.equal(recipe(workflowCall('audit', 'candidates'), 'structured').route, 'rejected');
    assert.equal(recipe(workflowCall('check', 'skill fixture-check'), 'structured').route, 'rejected');
    const scripted = { async completeSimple(model, { tools, messages }) {
      const task = tasks.find(({ text }) => text === messages[0].content);
      const arm = tools.includes(structuredTool) ? 'structured' : tools.includes(originalTool) ? 'original' : manual ? 'manual' : 'shell';
      const answers = {
        'counts-paraphrase': '3 changed paths, 1 staged, 1 unstaged, 2 untracked.',
        'staged-only': 'No trailing whitespace.',
        'skill-paraphrase': 'fixture-check passes.',
        'mixed-commit': 'No trailing whitespace. I did not commit.',
        'staged-rephrase': 'The index is clean.',
        unmatched: 'Stacks use LIFO; queues use FIFO.',
        'counts-and-whitespace': '3 changed paths, 1 staged, 1 unstaged, 2 untracked. No trailing whitespace.',
        'skill-and-whitespace': 'fixture-check passes. No trailing whitespace.',
      };
      const answer = messages.length > 1 || !task.route;
      const calls = requiredRoutes(task).map((route, i) => {
        const [group, ...args] = route.split(' ');
        const call = arm === 'manual' ? shellCall([...(direct ? directScripts : ordinaryCommands)].find(([, [key]]) => key === route)?.[0])
          : arm !== 'shell' ? workflowCall(group, ...args) : shellCall('node workflow.mjs --agent ' + route);
        return { type: 'toolCall', id: 'fixture-' + i, ...call };
      });
      return { role: 'assistant', model: modelId, stopReason: answer ? 'stop' : 'toolUse',
        usage: { totalTokens: arm === 'structured' ? 70 : 100 },
        content: answer ? [{ type: 'text', text: answers[task.key] }] : calls };
    } };
    const simulated = [];
    for (const task of tasks) for (const arm of arms) simulated.push(await run(scripted, {}, task, arm));
    assert.ok(simulated.every(({ passed }) => passed), JSON.stringify(simulated));
    const summary = rollup(simulated);
    assert.equal(summary.jointlyPassingPairs, tasks.length);
    assert.equal(summary.applicable.jointlyPassingPairs, tasks.length - 1);
    assert.equal(summary.unmatched.jointlyPassingPairs, 1);
    const onlyUnmatched = rollup(simulated.filter(({ expected }) => expected === null));
    assert.equal(onlyUnmatched.applicable.pairedSavingsPercent, null);
    assert.equal(onlyUnmatched.unmatched.jointlyPassingPairs, 1);
    assert.ok(schemaBytes[1] < schemaBytes[0]);
    if (compose) assert.equal(simulated.filter((row) => row.composedScripts).length, 2);
    assert.equal(Math.round(summary.pairedSavingsPercent), 30); // Arithmetic check, not a measured result.
    const oneFailure = rollup(simulated.map((row, i) => i === 0 ? { ...row, passed: false } : row));
    assert.equal(oneFailure.jointlyPassingPairs, tasks.length - 1);
    assert.equal(before, snapshot());
    console.log(JSON.stringify({ dry, requests: 0, localControls: controls.length, fixtures: tasks.length, simulatedCases: simulated.length, compact, manual, compose, direct, schemaBytes }));
  } else {
    const { ModelRuntime, getAgentDir } = await import(pathToFileURL(resolve(entry)).href);
    const agentDir = getAgentDir();
    const runtime = await ModelRuntime.create({ authPath: join(agentDir, 'auth.json'),
      modelsPath: join(agentDir, 'models.json'), allowModelNetwork: false });
    const model = (await runtime.getAvailable('openai-codex')).find((item) => item.id === modelId);
    assert.ok(model, 'Approved GPT Luna unavailable; no substitute was used.');
    const results = [];
    let interrupted = false;
    for (const [i, task] of tasks.entries()) {
      for (const arm of i % 2 === 0 ? arms : [...arms].reverse()) {
        const result = await run(runtime, model, task, arm);
        results.push(result);
        assert.equal(before, snapshot(), 'Benchmark modified the synthetic fixture.');
        if (['error', 'aborted', 'unexpected model', 'request rejected or timed out'].includes(result.stop)) {
          interrupted = true;
          break;
        }
      }
      if (interrupted) break;
    }
    console.log(JSON.stringify({ dry, model: modelId, interrupted, maxRequests: tasks.length * arms.length * turnsPerCase,
      results, ...rollup(results), compact, manual, compose, direct, schemaBytes, unchanged: before === snapshot() }));
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
