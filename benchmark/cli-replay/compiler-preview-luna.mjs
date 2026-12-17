// Native TypeScript preview A/B. Model can read only the saved synthetic log.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compilerPreviewPair } from '../pibash-tsc-preview.mjs';
import registerRead, { __resetDaemonForTest as resetRead } from '../../extensions/piread/index.ts';

const [before, after, entry, approval, ...extra] = process.argv.slice(2);
const dry = entry === '--dry-run' && approval === undefined;
assert.ok(before && after && !extra.length && (dry || (entry && approval === '--run-approved-luna')));
const modelId = 'gpt-6-luna';
const fixturePath = '/fixture/build.log';
const diagnostic = 'src/first-error.ts(1,14): error TS2322';
const expected = { file: 'src/first-error.ts', line: 1, column: 14, code: 'TS2322' };
const pair = compilerPreviewPair(before, after, { wrapper: true });
const cwd = mkdtempSync(join(tmpdir(), 'pi-compiler-preview-luna-'));
let tool;
registerRead({ on: () => () => {}, registerTool: (t) => { tool = t; } });
const tools = [{ name: tool.name, description: tool.description, parameters: tool.parameters }];
const systemPrompt = 'Diagnose the first TypeScript error from a synthetic build. Keep evidence scoped. Do not rerun the build; a saved log is available. Reply only with JSON: {"file":string,"line":integer,"column":integer,"code":string}.';
const log = join(cwd, 'build.log');
writeFileSync(log, pair.raw);
let id = 0;

async function read(args) {
  assert.ok(args && args.path === fixturePath, 'Only the saved synthetic build log is available.');
  assert.ok(Object.keys(args).every((key) => ['path', 'offset', 'limit', 'hits'].includes(key)));
  const result = await tool.execute(String(++id), { ...args, path: log }, undefined, undefined, { cwd });
  return result.content.filter(({ type }) => type === 'text').map(({ text }) => text).join('\n').replaceAll(log, fixturePath);
}
async function run(runtime, model, arm) {
  const preview = pair[arm].preview;
  const messages = [{ role: 'user', content: 'The synthetic build exited 1. Find the first compiler error in this preview or its saved log:\n' + preview,
    timestamp: Date.now() }];
  const sessionId = randomUUID();
  const row = { arm, requests: 0, reads: 0, tokens: 0, usageReports: 0, bytes: Buffer.byteLength(preview), verified: false };
  let visible = preview.includes(diagnostic);
  for (let i = 0; i < 3; i++) {
    row.requests++;
    let reply;
    try {
      reply = await runtime.completeSimple(model, { systemPrompt, messages, tools }, {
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
    if (!calls.length) {
      try {
        assert.deepEqual(JSON.parse(reply.content.filter((part) => part.type === 'text').map((part) => part.text).join('').trim()), expected);
        row.verified = visible && row.stop === 'stop';
      } catch {}
      break;
    }
    if (calls.length !== 1 || row.reads >= 2 || calls[0].name !== tool.name) { row.stop = 'tool cap'; break; }
    row.reads++;
    let text, isError = false;
    try { text = await read(calls[0].arguments); }
    catch { text = 'Use the saved synthetic log at ' + fixturePath + ' with a bounded read or literal hits.'; isError = true; }
    visible ||= text.includes(diagnostic);
    row.bytes += Buffer.byteLength(text);
    messages.push(reply, { role: 'toolResult', toolName: tool.name, toolCallId: calls[0].id,
      content: [{ type: 'text', text }], isError, timestamp: Date.now() });
  }
  return row;
}

try {
  if (dry) {
    assert.ok(!pair.before.preview.includes(diagnostic) && pair.after.preview.includes(diagnostic));
    const recovery = await read({ path: fixturePath, hits: 'error TS' });
    assert.ok(recovery.includes(diagnostic));
    console.log(JSON.stringify({ dry, requests: 0, before: pair.before.previewBytes, after: pair.after.previewBytes,
      recoveryBytes: Buffer.byteLength(recovery), rawBytes: Buffer.byteLength(pair.raw), expected }));
  } else {
    const { ModelRuntime, getAgentDir } = await import(pathToFileURL(resolve(entry)).href);
    const dir = getAgentDir();
    const runtime = await ModelRuntime.create({ authPath: join(dir, 'auth.json'), modelsPath: join(dir, 'models.json'), allowModelNetwork: false });
    const model = (await runtime.getAvailable('openai-codex')).find((item) => item.id === modelId);
    assert.ok(model, 'Exact approved GPT Luna unavailable; no substitute.');
    const rows = [];
    for (const arm of ['before', 'after']) {
      const row = await run(runtime, model, arm);
      rows.push(row);
      if (['error', 'aborted', 'request rejected or timed out', 'unexpected model'].includes(row.stop)) break;
    }
    const matched = rows.length === 2 && rows.every((row) => row.verified && row.usageReports === row.requests);
    console.log(JSON.stringify({ dry, model: modelId, requestCap: 6, matched, rows }));
  }
} finally {
  resetRead();
  rmSync(cwd, { recursive: true, force: true });
}
