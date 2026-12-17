// Live calls require per-run GPT Luna approval. Only generated fixture evidence leaves this process.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [entry, approval, ...extra] = process.argv.slice(2);
const dry = entry === '--dry-run' && approval === undefined;
assert.ok(!extra.length && (dry || entry && approval === '--run-approved-luna'));
const modelId = 'gpt-6-luna';
const cases = [
  { key: 'exact-match', count: 12, positions: [8] },
  { key: 'multiple-matches', count: 14, positions: [3, 14] },
  { key: 'no-match', count: 12, positions: [] },
];
const perArm = 3;
const root = mkdtempSync(join(tmpdir(), 'pi-hunk-luna-'));
const script = fileURLToPath(new URL('../../scripts/workflows/review/changed-lines.mjs', import.meta.url));
const path = 'fixture.conf';
const systemPrompt = 'Inspect the synthetic staged diff. Verify exact evidence via tools and reply only with the requested JSON. Do not guess. An unchanged occurrence in the staged file is not a changed line.';
const tool = (name, description, properties = {}) => ({
  name, description, parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
});
const ordinary = [
  tool('read_patch', 'Read the full staged Git diff of fixture.conf.'),
  tool('git_search', 'Run a native Git literal staged-file search for the known symbol. Returns line numbers, including unchanged lines.'),
];
const indexed = [...ordinary, tool('read_changed_lines', 'Return added or replacement lines matching the known symbol, with staged line numbers; excludes unchanged lines.')];

function prepare(cwd, task) {
  const env = { HOME: root, TMPDIR: root, PATH: dirname(process.execPath) + ':/usr/bin:/bin',
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' };
  const exec = (command, args) => execFileSync(command, args, { env, cwd, encoding: 'utf8', timeout: 5000,
    maxBuffer: 512 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const git = (...args) => exec('/usr/bin/git', ['--no-optional-locks', ...args]);
  git('init', '-q');
  const data = (updated) => Array.from({ length: task.count }, (_, i) => {
    const value = updated ? i * 37 + 712 : i * 17 + 35;
    const symbol = task.positions.includes(i + 1) ? 'retry_limit' : 'retry_limit_extra_' + (i + 1);
    const filler = task.positions.includes(i + 1) ? '' : ' #' + (updated ? 'next' : 'prev').repeat(85);
    return [symbol + '=' + value + filler, 'retry_limit=5', '# unchanged gap', ''].join('\n');
  }).join('\n') + '\n';
  writeFileSync(join(cwd, path), data(false));
  git('add', '--', path);
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'base');
  writeFileSync(join(cwd, path), data(true));
  git('add', '--', path);
  const patch = () => git('diff', '--cached', '--no-ext-diff', '--no-textconv', '--unified=0', '--', path);
  const fingerprint = () => git('status', '--porcelain=v1') + git('diff', '--') + patch() + git('rev-parse', 'HEAD');
  const before = fingerprint();
  function read(name, args, arm) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) return;
    const keys = Object.keys(args);
    if (name === 'read_patch' && keys.length === 0) return patch();
    if (name === 'git_search' && keys.length === 0) return git('grep', '--cached', '-n', '-w', '-F', 'retry_limit', '--', path);
    if (name === 'read_changed_lines' && arm === 'index' && keys.length === 0) {
      return exec(process.execPath, [script, 'staged', path, 'retry_limit']);
    }
  }
  const answer = { matches: task.positions.map((at) => ({ line: (at - 1) * 4 + 1, value: (at - 1) * 37 + 712 })) };
  const prompt = 'Find every added or replaced staged line assigning retry_limit in fixture.conf. Do not include unchanged assignments. Reply only as {"matches":[{"line":integer,"value":integer}]} in file order, or {"matches":[]} if there are none.';
  return { read, answer, prompt, unchanged: () => fingerprint() === before };
}
function grade(text, answer) {
  try { assert.deepEqual(JSON.parse(text.trim()), answer); return true; } catch { return false; }
}
async function run(runtime, model, task, source, arm) {
  const messages = [{ role: 'user', content: source.prompt, timestamp: Date.now() }];
  const sessionId = randomUUID();
  const row = { task: task.key, arm, requests: 0, usageReports: 0, tokens: 0, cached: 0, bytes: 0, calls: [], verified: false };
  const observed = new Set();
  for (let i = 0; i < perArm; i++) {
    row.requests++;
    let reply;
    try {
      reply = await runtime.completeSimple(model, { systemPrompt, messages, tools: arm === 'index' ? indexed : ordinary }, {
        reasoning: 'medium', maxTokens: 400, maxRetries: 0, transport: 'sse', sessionId, signal: AbortSignal.timeout(45000),
      });
    } catch { row.stop = 'request rejected or timed out'; break; }
    if (reply.model !== modelId) { row.stop = 'unexpected model'; break; }
    row.stop = reply.stopReason;
    if ((reply.usage?.totalTokens ?? 0) > 0) row.usageReports++;
    row.tokens += reply.usage?.totalTokens ?? 0;
    row.cached += reply.usage?.cacheRead ?? 0;
    if (['error', 'aborted'].includes(row.stop)) break;
    const calls = reply.content.filter((part) => part.type === 'toolCall');
    if (!calls.length) {
      const correct = grade(reply.content.filter((part) => part.type === 'text').map((part) => part.text).join(''), source.answer);
      const enoughEvidence = observed.has('patch') || observed.has('changed-lines');
      row.verified = correct && enoughEvidence && row.stop === 'stop' && source.unchanged();
      break;
    }
    if (calls.length > 3 || row.calls.length + calls.length > 6) { row.stop = 'tool-call cap'; break; }
    messages.push(reply);
    for (const call of calls) {
      const output = source.read(call.name, call.arguments, arm);
      const rejected = output === undefined;
      const text = output ?? 'Unsupported request. Use the listed read-only tools and valid line or page numbers.';
      row.calls.push(rejected ? 'rejected' : call.name);
      row.bytes += Buffer.byteLength(text);
      if (!rejected && call.name === 'read_patch') observed.add('patch');
      if (!rejected && call.name === 'read_changed_lines') observed.add('changed-lines');
      messages.push({ role: 'toolResult', toolName: call.name, toolCallId: call.id,
        content: [{ type: 'text', text }], isError: rejected, timestamp: Date.now() });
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
    assert.ok(model, 'Exact approved GPT Luna not available; no substitute was used.');
  }
  const results = [];
  let stopped = false;
  for (const [i, task] of cases.entries()) {
    const source = prepare(execFileSync('/usr/bin/mktemp', ['-d', join(root, 'case-XXXXXX')], { encoding: 'utf8' }).trim(), task);
    if (dry) {
      const patch = source.read('read_patch', {}, 'ordinary');
      const candidate = source.read('read_changed_lines', {}, 'index');
      assert.equal(source.read('read_changed_lines', {}, 'ordinary'), undefined);
      const reported = JSON.parse(candidate);
      assert.equal(reported.clipped, false);
      const derived = { matches: reported.matches.map(({ line, text }) => ({ line, value: Number(text.split('=')[1]) })) };
      assert.deepEqual(derived, source.answer);
      assert.ok(grade(JSON.stringify(derived), source.answer) && !grade('{}', source.answer));
      assert.ok(source.unchanged());
      results.push({ task: task.key, rawBytes: Buffer.byteLength(patch), candidateBytes: Buffer.byteLength(candidate) });
      continue;
    }
    for (const arm of i % 2 ? ['index', 'ordinary'] : ['ordinary', 'index']) {
      const row = await run(runtime, model, task, source, arm);
      results.push(row);
      assert.ok(source.unchanged(), 'Synthetic staged fixture changed.');
      if (['error', 'aborted', 'unexpected model', 'request rejected or timed out'].includes(row.stop)) {
        stopped = true;
        break;
      }
    }
    if (stopped) break;
  }
  const sums = (rows, arm) => rows.filter((row) => row.arm === arm).reduce((n, row) => n + row.tokens, 0);
  const matched = cases.filter((task) => ['ordinary', 'index'].every((arm) =>
    results.some((row) => row.task === task.key && row.arm === arm && row.verified && row.requests === row.usageReports)));
  const comparable = results.filter((row) => matched.some((task) => task.key === row.task));
  console.log(JSON.stringify({ dry, model: dry ? null : modelId, stopped, requestCap: perArm * cases.length * 2,
    requests: results.reduce((n, row) => n + (row.requests ?? 0), 0), matchedTasks: matched.length,
    matchedTokens: [sums(comparable, 'ordinary'), sums(comparable, 'index')], results }));
} finally {
  rmSync(root, { recursive: true, force: true });
}
