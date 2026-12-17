// Compare native edit recovery with and without its precise reread hint.
// Only synthetic files. Dry run never initializes a live provider.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import registerEdit, { __resetDaemonForTest as resetEdit } from '../../extensions/piedit/index.ts';
import registerRead, { __resetDaemonForTest as resetRead } from '../../extensions/piread/index.ts';

const [entry, approval, ...extra] = process.argv.slice(2);
const dry = entry === '--dry-run' && approval === undefined;
assert.ok(!extra.length && (dry || entry && approval === '--run-approved-luna'));
const modelId = 'gpt-6-luna';
const root = mkdtempSync(join(tmpdir(), 'pi-native-edit-hint-'));
const tools = new Map();
const harness = { on: () => () => {}, registerTool: (tool) => tools.set(tool.name, tool) };
registerEdit(harness); registerRead(harness);
const cases = [
  { name: 'near-top', top: 14, tail: 145, key: 'delivery_mode', before: 'weekly', after: 'daily' },
  { name: 'deep', top: 207, tail: 75, key: 'retry_mode', before: 'slow', after: 'fast' },
];
const arms = ['generic', 'hint'];
const systemPrompt = 'Recover the rejected edit in synthetic fixture.txt using the available read and edit tools. Modify only the named setting. Verify the current anchor before editing; no shell is available.';
let id = 0;
const schemas = [...tools.values()].map(({ name, description, parameters }) => ({ name, description, parameters }));

async function exercise(task, arm) {
  const cwd = mkdtempSync(join(root, 'case-'));
  const path = join(cwd, 'fixture.txt');
  const lines = (length, label) => Array.from({ length }, (_, i) => '# synthetic ' + label + ' ' + (i + 1) + ' docs filler');
  const old = 'BEGIN managed\n' + task.key + ' = ' + task.before + '\nEND managed';
  const updated = old.replace(task.before, task.after);
  const original = [...lines(task.top, 'top'), old, ...lines(task.tail, 'tail'), ''].join('\n');
  const expected = original.replace(old, updated);
  writeFileSync(path, original);
  async function invoke(name, args) {
    // Both arms use the registered native tool; confine it to this one generated file.
    if (!tools.has(name) || !args || args.path !== 'fixture.txt') throw new Error('Only synthetic fixture.txt is available.');
    const safe = name === 'piread' ? Object.fromEntries(Object.entries(args).filter(([key]) => ['offset', 'limit', 'hits'].includes(key)))
      : { edits: args.edits };
    const result = await tools.get(name).execute(String(++id), { path, ...safe }, undefined, undefined, { cwd });
    return result.content.filter(({ type }) => type === 'text').map(({ text }) => text).join('\n');
  }
  let originalError;
  try {
    await invoke('piedit', { path: 'fixture.txt', edits: [{ oldText: old.replace(task.before, 'stale'), newText: updated }] });
  } catch (error) { originalError = String(error.message); }
  assert.equal(readFileSync(path, 'utf8'), original, 'A rejected edit must not mutate the file.');
  const hint = /Start your reread at line (\d+) with limit (\d+)/.exec(originalError ?? '');
  assert.ok(hint, originalError);
  // Omit paths from both versions; the only variable is the installed diagnostic's location hint.
  const actual = originalError.replaceAll(path, 'fixture.txt');
  const generic = actual.replace(/\s*Start your reread at line \d+ with limit \d+\.[\s\S]*$/u, '');
  assert.ok(generic !== actual);
  const evidence = arm === 'hint' ? actual : generic;
  return { invoke, evidence, offset: Number(hint[1]), limit: Number(hint[2]), old, updated,
    verify: () => readFileSync(path, 'utf8') === expected };
}

async function run(runtime, model, task, arm, fixture) {
  const messages = [{ role: 'user', content: 'Update ' + task.key + ' to ' + task.after +
    ' in fixture.txt. The previous exact edit failed. Native tool result: ' + fixture.evidence,
    timestamp: Date.now() }];
  const sessionId = randomUUID();
  const row = { task: task.name, arm, requests: 0, tokens: 0, usageReports: 0, calls: ['rejected-piedit'],
    evidenceBytes: Buffer.byteLength(fixture.evidence), verified: false };
  for (let i = 0; i < 4; i++) {
    row.requests++;
    let reply;
    try {
      reply = await runtime.completeSimple(model, { systemPrompt, messages, tools: schemas }, {
        reasoning: 'medium', maxTokens: 500, maxRetries: 0, sessionId, transport: 'sse',
        signal: AbortSignal.timeout(45000),
      });
    } catch { row.stop = 'request rejected or timed out'; break; }
    if (reply.model !== modelId) { row.stop = 'unexpected model'; break; }
    row.stop = reply.stopReason;
    if ((reply.usage?.totalTokens ?? 0) > 0) row.usageReports++;
    row.tokens += reply.usage?.totalTokens ?? 0;
    if (['error', 'aborted'].includes(row.stop)) break;
    const calls = reply.content.filter((part) => part.type === 'toolCall');
    if (!calls.length) {
      row.verified = fixture.verify() && row.stop === 'stop' && row.calls.includes('piread');
      break;
    }
    if (calls.length > 2 || row.calls.length + calls.length > 6) { row.stop = 'tool cap'; break; }
    messages.push(reply);
    for (const call of calls) {
      let text, isError = false;
      try { text = await fixture.invoke(call.name, call.arguments); }
      catch (error) { text = String(error.message); isError = true; }
      text = text.replaceAll(root, '<synthetic>');
      row.evidenceBytes += Buffer.byteLength(text);
      row.calls.push(isError ? call.name + ':error' : call.name);
      messages.push({ role: 'toolResult', toolName: call.name, toolCallId: call.id,
        content: [{ type: 'text', text }], isError, timestamp: Date.now() });
    }
  }
  return row;
}

try {
  let runtime, model;
  if (!dry) {
    const { ModelRuntime, getAgentDir } = await import(pathToFileURL(resolve(entry)).href);
    const dir = getAgentDir();
    runtime = await ModelRuntime.create({ authPath: join(dir, 'auth.json'), modelsPath: join(dir, 'models.json'), allowModelNetwork: false });
    model = (await runtime.getAvailable('openai-codex')).find((item) => item.id === modelId);
    assert.ok(model, 'Exact approved GPT Luna unavailable; no substitute.');
  }
  const results = [];
  let stopped = false;
  for (const [i, task] of cases.entries()) {
    for (const arm of i % 2 ? [...arms].reverse() : arms) {
      const fixture = await exercise(task, arm);
      if (dry) {
        const path = 'fixture.txt';
        let seen = '';
        if (arm === 'hint') {
          seen = await fixture.invoke('piread', { path, offset: fixture.offset, limit: fixture.limit });
        } else {
          for (let offset = 1; offset <= 301 && !seen.includes(fixture.old); offset += 90) {
            seen += await fixture.invoke('piread', { path, offset, limit: 100 });
          }
        }
        assert.ok(seen.includes(fixture.old), task.name + ': ' + arm);
        const result = await fixture.invoke('piedit', { path, edits: [{ oldText: fixture.old, newText: fixture.updated }] });
        assert.ok(fixture.verify());
        results.push({ task: task.name, arm, verified: true, evidenceBytes: Buffer.byteLength(fixture.evidence + seen + result) });
        continue;
      }
      const row = await run(runtime, model, task, arm, fixture);
      results.push(row);
      if (['error', 'aborted', 'request rejected or timed out', 'unexpected model'].includes(row.stop)) { stopped = true; break; }
    }
    if (stopped) break;
  }
  const pairs = cases.filter((task) => arms.every((arm) => results.some((row) => row.task === task.name && row.arm === arm &&
    row.verified && row.requests > 0 && row.requests === row.usageReports)));
  const matchedTokens = arms.map((arm) => results.filter((row) => row.arm === arm && pairs.some((task) => task.name === row.task))
    .reduce((sum, row) => sum + row.tokens, 0));
  console.log(JSON.stringify({ dry, stopped, requestCap: 16, requests: results.reduce((sum, row) => sum + (row.requests ?? 0), 0),
    matchedPairs: pairs.length, matchedTokens, results }));
} finally {
  resetRead();
  resetEdit();
  rmSync(root, { recursive: true, force: true });
}
