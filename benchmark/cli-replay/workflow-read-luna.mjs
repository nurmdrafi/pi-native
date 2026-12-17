// Approved live comparison on synthetic files only. Dry run never initializes a model.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [entry, approval, ...extra] = process.argv.slice(2);
const dry = entry === '--dry-run' && approval === undefined;
assert.ok(!extra.length && (dry || entry && approval === '--run-approved-luna'),
  'Usage: workflow-read-luna.mjs --dry-run | PI_SDK_ENTRY --run-approved-luna');
const modelId = 'gpt-6-luna';
const provider = 'openai-codex';
const keys = ['input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens'];
const caps = { perArm: 3, total: 12, maxOutputTokens: 400, timeoutMs: 45_000 };
const reader = fileURLToPath(new URL('../../bin/piread', import.meta.url));
const systemPrompt = 'The file is a synthetic fixture. Call read_evidence to verify the values. Reply only with the requested JSON; do not infer missing values.';
const tools = [{ name: 'read_evidence', description: 'Return local read-only evidence from the synthetic config file.',
  parameters: { type: 'object', additionalProperties: false, properties: {} } }];

const fixture = mkdtempSync(join(tmpdir(), 'pi-read-luna-'));
const cases = [
  { name: 'known-symbol', lines: 95, at: [49], answer: { port: 7291 },
    entries: ['servicePort = 7291'], target: 'servicePort',
    prompt: 'What is servicePort in this file? Verify with the evidence tool. Reply as {"port": integer}.' },
  { name: 'complete-small-file', lines: 65, at: [1, 61], answer: { start: 4217, end: 6903 },
    entries: ['rangeStart = 4217', 'rangeEnd = 6903'],
    prompt: 'Read the complete small file to verify rangeStart and rangeEnd. Reply as {"start": integer, "end": integer}.' },
];

function grade(text, answer) {
  try {
    const value = JSON.parse(text.trim());
    assert.deepEqual(value, answer);
    return true;
  } catch { return false; }
}
function prepare(task) {
  const lines = Array.from({ length: task.lines }, (_, i) =>
    'fixtureOption' + String(i + 1).padStart(3, '0') + ' = fixture-' + (i + 1));
  task.at.forEach((line, i) => { lines[line] = task.entries[i]; });
  const path = join(fixture, 'fixture.conf');
  const original = lines.join('\n') + '\n';
  writeFileSync(path, original);
  const outputs = {};
  for (const arm of ['baseline', 'routed']) {
    const args = arm === 'routed' && task.target ? ['--hits', task.target] : [];
    const reply = JSON.parse(execFileSync(reader, ['--path', path, ...args],
      { cwd: fixture, encoding: 'utf8', timeout: 5000 }));
    assert.equal(reply.ok, true);
    for (const expected of task.entries) assert.ok(reply.content.includes(expected));
    if (args.length === 0) {
      assert.ok(!reply.truncation, 'expected a full small fixture');
      for (const line of lines) assert.ok(reply.content.includes(line));
    }
    outputs[arm] = reply.content;
  }
  return { outputs, unchanged: () => readFileSync(path, 'utf8') === original };
}

let budget = 0;
async function run(runtime, model, task, arm, source) {
  const messages = [{ role: 'user', content: task.prompt, timestamp: Date.now() }];
  const stats = { case: task.name, arm, requests: 0, evidenceCalls: 0, evidenceBytes: 0, usage: [], correct: false };
  const sessionId = randomUUID();
  const start = performance.now();
  for (let i = 0; i < caps.perArm && budget < caps.total; i++) {
    budget++;
    stats.requests++;
    let reply;
    try {
      reply = await runtime.completeSimple(model, { systemPrompt, messages, tools }, {
        reasoning: 'medium', maxTokens: caps.maxOutputTokens, maxRetries: 0,
        transport: 'sse', sessionId, signal: AbortSignal.timeout(caps.timeoutMs),
      });
    } catch {
      stats.stop = 'request rejected or timed out';
      break;
    }
    if (reply.model !== modelId) { stats.stop = 'unexpected model'; break; }
    stats.stop = reply.stopReason;
    if (reply.usage) stats.usage.push(Object.fromEntries(keys.map((key) => [key, reply.usage[key] ?? 0])));
    if (['error', 'aborted'].includes(stats.stop)) break;
    const calls = reply.content.filter((part) => part.type === 'toolCall');
    if (!calls.length) {
      stats.correct = grade(reply.content.filter((part) => part.type === 'text').map((part) => part.text).join(''), task.answer);
      break;
    }
    if (calls.length !== 1 || stats.evidenceCalls || calls[0].name !== 'read_evidence' ||
        !calls[0].arguments || Object.keys(calls[0].arguments).length) {
      stats.stop = 'unexpected tool call';
      break;
    }
    const output = source.outputs[arm];
    stats.evidenceCalls++;
    stats.evidenceBytes += Buffer.byteLength(output);
    messages.push(reply, { role: 'toolResult', toolCallId: calls[0].id, toolName: 'read_evidence',
      content: [{ type: 'text', text: output }], isError: false, timestamp: Date.now() });
  }
  stats.verified = stats.stop === 'stop' && stats.correct && stats.evidenceCalls === 1 && source.unchanged();
  stats.ms = Math.round(performance.now() - start);
  return stats;
}

try {
  let runtime, model;
  if (!dry) {
    const { ModelRuntime, getAgentDir } = await import(pathToFileURL(resolve(entry)).href);
    const agentDir = getAgentDir();
    runtime = await ModelRuntime.create({ authPath: join(agentDir, 'auth.json'),
      modelsPath: join(agentDir, 'models.json'), allowModelNetwork: false });
    model = (await runtime.getAvailable(provider)).find((item) => item.id === modelId);
    assert.ok(model, 'Approved GPT Luna unavailable; no substitute was selected.');
  }
  const results = [];
  for (const [index, task] of cases.entries()) {
    const source = prepare(task);
    if (dry) {
      const { baseline, routed } = source.outputs;
      if (task.target) assert.ok(Buffer.byteLength(routed) < Buffer.byteLength(baseline));
      else assert.equal(routed, baseline);
      assert.ok(grade(JSON.stringify(task.answer), task.answer) && !grade('{}', task.answer));
      assert.ok(source.unchanged());
      results.push({ case: task.name, baselineBytes: Buffer.byteLength(baseline), routedBytes: Buffer.byteLength(routed) });
      continue;
    }
    for (const arm of index ? ['routed', 'baseline'] : ['baseline', 'routed']) {
      const row = await run(runtime, model, task, arm, source);
      results.push(row);
      if (['error', 'aborted', 'unexpected model', 'request rejected or timed out'].includes(row.stop)) break;
    }
    if (['error', 'aborted', 'unexpected model', 'request rejected or timed out'].includes(results.at(-1).stop)) break;
  }
  console.log(JSON.stringify({ dry, model: dry ? null : modelId, requests: budget, results }));
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
