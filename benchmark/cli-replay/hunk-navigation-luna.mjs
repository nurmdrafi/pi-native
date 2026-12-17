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
  { key: 'first-page', count: 10, target: 8 },
  { key: 'later-page', count: 14, target: 14 },
  { key: 'whole-patch', count: 3, target: null },
];
const perArm = 4;
const root = mkdtempSync(join(tmpdir(), 'pi-hunk-luna-'));
const script = fileURLToPath(new URL('../../scripts/workflows/review/hunks.mjs', import.meta.url));
const path = 'fixture.conf';
const systemPrompt = 'Inspect only the synthetic staged file. Verify exact evidence via tools and reply only with the requested JSON. Do not guess. If asked to inspect the complete patch, read it in full rather than relying on a list of ranges.';
const tool = (name, description, properties = {}) => ({
  name, description, parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
});
const ordinary = [
  tool('read_patch', 'Read the full staged Git diff of fixture.conf.'),
  tool('read_lines', 'Read up to five staged lines of fixture.conf starting at the given one-based line.',
    { line: { type: 'integer', minimum: 1 } }),
];
const indexed = [...ordinary, tool('read_hunks', 'List staged changed line ranges without file content; 12 hunks per page.',
  { page: { type: 'integer', minimum: 1 } })];

function prepare(cwd, task) {
  const env = { HOME: root, TMPDIR: root, PATH: dirname(process.execPath) + ':/usr/bin:/bin',
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' };
  const exec = (command, args) => execFileSync(command, args, { env, cwd, encoding: 'utf8', timeout: 5000,
    maxBuffer: 512 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const git = (...args) => exec('/usr/bin/git', ['--no-optional-locks', ...args]);
  git('init', '-q');
  const data = (updated) => Array.from({ length: task.count }, (_, i) => {
    const value = updated ? i * 37 + 712 : i * 17 + 35;
    const filler = task.target ? ' ' + (updated ? 'next' : 'prev').repeat(125) : '';
    return ['setting_' + (i + 1) + '=' + value + filler, '', '# gap', ''].join('\n');
  }).join('\n') + '\n';
  writeFileSync(join(cwd, path), data(false));
  git('add', '--', path);
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'base');
  writeFileSync(join(cwd, path), data(true));
  git('add', '--', path);
  const staged = git('show', ':' + path).split('\n');
  const patch = () => git('diff', '--cached', '--no-ext-diff', '--no-textconv', '--unified=0', '--', path);
  const fingerprint = () => git('status', '--porcelain=v1') + git('diff', '--') + patch() + git('rev-parse', 'HEAD');
  const before = fingerprint();
  const pages = Math.ceil(task.count / 12);
  function read(name, args, arm) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) return;
    const keys = Object.keys(args);
    if (name === 'read_patch' && keys.length === 0) return patch();
    if (name === 'read_hunks' && arm === 'index' && keys.length === 1 &&
        Number.isInteger(args.page) && args.page >= 1 && args.page <= pages) {
      return exec(process.execPath, [script, 'staged', path, String(args.page)]);
    }
    if (name === 'read_lines' && keys.length === 1 && Number.isInteger(args.line) &&
        args.line >= 1 && args.line < staged.length) {
      return staged.slice(args.line - 1, args.line + 4).map((line, i) => (args.line + i) + ': ' + line).join('\n');
    }
  }
  const answer = task.target === null ? { values: Array.from({ length: task.count }, (_, i) => i * 37 + 712) }
    : { line: (task.target - 1) * 4 + 1, value: (task.target - 1) * 37 + 712 };
  const prompt = task.target === null
    ? 'Inspect the complete staged patch and report the new numeric values for all changed settings in file order as {"values":[integers]}.'
    : 'In the staged file, find setting_' + task.target +
      ' and verify its new numeric value and one-based line. Reply as {"line":integer,"value":integer}.';
  return { read, answer, pages, prompt, unchanged: () => fingerprint() === before };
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
      const enoughEvidence = task.target === null ? observed.has('patch') : observed.has('patch') || observed.has('target-line');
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
      if (!rejected && call.name === 'read_lines' && task.target !== null &&
          call.arguments.line <= source.answer.line && call.arguments.line + 4 >= source.answer.line) observed.add('target-line');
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
      const displays = Array.from({ length: source.pages }, (_, j) => source.read('read_hunks', { page: j + 1 }, 'index'));
      assert.equal(source.read('read_hunks', { page: 1 }, 'ordinary'), undefined);
      assert.equal(source.read('read_lines', { line: '../outside' }, 'index'), undefined);
      assert.equal(source.read('read_hunks', { page: source.pages + 1 }, 'index'), undefined);
      const mapped = displays.flatMap((display) => [...display.matchAll(/^old \d+ \(\d+ lines\), new (\d+) \(\d+ lines\)$/gm)]).map((match) => Number(match[1]));
      assert.deepEqual(mapped, Array.from({ length: task.count }, (_, j) => j * 4 + 1));
      const lines = task.target === null ? patch : source.read('read_lines', { line: source.answer.line }, 'index');
      assert.match(lines, new RegExp(task.target === null ? 'setting_3=' + source.answer.values[2] : 'setting_' + task.target + '=' + source.answer.value));
      assert.ok(grade(JSON.stringify(source.answer), source.answer) && !grade('{}', source.answer));
      assert.ok(source.unchanged());
      results.push({ task: task.key, rawBytes: Buffer.byteLength(patch),
        indexedEvidenceBytes: task.target === null ? Buffer.byteLength(patch) : Buffer.byteLength(displays.slice(0, Math.ceil(task.target / 12)).join('') + lines) });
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
  const matched = cases.filter((task) => task.target !== null && ['ordinary', 'index'].every((arm) =>
    results.some((row) => row.task === task.key && row.arm === arm && row.verified && row.requests === row.usageReports)));
  const comparable = results.filter((row) => matched.some((task) => task.key === row.task));
  console.log(JSON.stringify({ dry, model: dry ? null : modelId, stopped, requestCap: perArm * cases.length * 2,
    requests: results.reduce((n, row) => n + (row.requests ?? 0), 0), matchedNavigation: matched.length,
    matchedTokens: [sums(comparable, 'ordinary'), sums(comparable, 'index')], results }));
} finally {
  rmSync(root, { recursive: true, force: true });
}
