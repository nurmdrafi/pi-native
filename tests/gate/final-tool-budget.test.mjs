import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
process.env.PI_FINAL_TOOL_BUDGET = '1';
process.env.PGATE_EDIT_REGION_GUARD = 'error';
process.env.PGATE_EDIT_ANCHOR_GUARD = 'error';
process.env.PGATE_NATIVE_BASH_FIRST = 'off';
await import('./harness/stub.mjs');
const { registerPermissionGate: gate } = await import('../../extensions/permission-gate/index.ts');
const dist = new URL('../../node_modules/@earendil-works/pi-coding-agent/dist/', import.meta.url);
const { ExtensionRunner } = await import(new URL('core/extensions/runner.js', dist));
const { convertToLlm } = await import(new URL('core/messages.js', dist));
const { convertResponsesMessages } = await import(new URL('api/openai-responses-shared.js', import.meta.resolve('@earendil-works/pi-ai')));

const text = (text) => ({ type: 'text', text });
const outputText = (blocks) => blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
function setup(cwd = process.cwd(), branch = []) {
  const handlers = new Map();
  gate({ on(event, handler) { handlers.set(event, [...(handlers.get(event) ?? []), handler]); } });
  const runner = new ExtensionRunner([{ path: 'permission-gate', handlers }], {}, cwd, { getBranch: () => branch }, {});
  runner.getContextUsageFn = () => ({ tokens: 175_000 });
  let seq = 0;
  return {
    runner,
    async start() { await runner.emit({ type: 'session_start', reason: 'startup' }); },
    async tools(...names) { for (const name of names) await runner.emitToolCall({ type: 'tool_call', toolName: name, input: {}, toolCallId: `warm-${name}` }); },
    async call(toolName, input, result) {
      const call = { type: 'tool_call', toolName, input, toolCallId: `budget-${process.pid}-${++seq}` };
      const block = await runner.emitToolCall(call);
      if (block?.block || !result) return { block, call };
      const ev = { ...call, ...result, type: 'tool_result' };
      const final = { ...ev, ...(await runner.emitToolResult(ev)), role: 'toolResult', timestamp: Date.now() };
      const [projected] = convertToLlm([final]);
      const request = convertResponsesMessages({ id: 'test', provider: 'openai', input: ['text', 'image'] }, { messages: [projected] }, new Set());
      return { final, request, call };
    },
  };
}

function assertBudget(blocks, bytes, lines) {
  const s = outputText(blocks);
  assert.ok(Buffer.byteLength(s) <= bytes, `over budget: ${Buffer.byteLength(s)} > ${bytes} bytes`);
  assert.ok(s.split('\n').length <= lines, `over budget: ${s.split('\n').length} > ${lines} lines`);
  return s;
}

test('native daemon omissions expose one exact raw recovery under both budget profiles', async (t) => {
  const { default: native, __resetDaemonForTest: resetDaemon } = await import('../../extensions/superbash/index.ts');
  const bin = resolve(process.env.SUPERBASH_BIN ?? 'bin/superbash');
  const dir = mkdtempSync(join(tmpdir(), 'superbash-recovery-test-'));
  const saved = { ...process.env };
  const expired = join(dir, 'superbash-recovery-123-456.log');
  writeFileSync(expired, 'expired', { mode: 0o600 });
  const old = Date.now() / 1000 - 2 * 24 * 60 * 60;
  utimesSync(expired, old, old);
  try {
    process.env.SUPERBASH_BIN = bin;
    let tool;
    native({ on() {}, registerTool(value) { tool = value; } });
    for (const budget of ['0', '1']) {
      process.env.PI_FINAL_TOOL_BUDGET = budget;
      for (const count of [120, 2200]) {
        resetDaemon();
        process.env.TMPDIR = dir;
        const failure = count > 2000 ? "printf 'fatal: diagnostic\\n'; exit 9" : '';
        const command = `for ((i=1;i<=${count};i++)); do printf 'fixture-%03d-hidden-marker\\n' "$i"; done; ${failure}`;
        const result = await tool.execute('recover', { command }, undefined, undefined, { cwd: process.cwd() });
        const path = result.details?.fullOutputPath;
        assert.ok(path);
        assert.equal(existsSync(expired), false);
        try {
          const { final, request } = await setup().call('superbash', { command }, result);
          const preview = assertBudget(final.content, 2048, 40);
          assert.deepEqual(request.map((part) => part.output), [preview]);
          assert.equal(preview.split('[Full output: ').length, 2);
          assert.ok(preview.includes(path));
          assert.equal(Boolean(result.details.truncation), count > 2000);
          const expected = Array.from({ length: count }, (_, i) => `fixture-${String(i + 1).padStart(3, '0')}-hidden-marker\n`).join('') + (failure ? 'fatal: diagnostic\n' : '');
          assert.doesNotMatch(preview, /fixture-060-hidden-marker/);
          assert.equal(readFileSync(path, 'utf8'), expected);
          assert.equal(statSync(path).mode & 0o777, 0o600);
          if (failure) assert.match(preview, /fatal: diagnostic[\s\S]*Command exited with code 9$/);
          const direct = outputText(result.content);
          const size = s => `${Buffer.byteLength(s, 'utf8')} B / ${s.split('\n').length} lines`;
          t.diagnostic(`budget=${budget} fixture=${count}: pre-gate ${size(direct)}, projected ${size(preview)}`);
        } finally {
          unlinkSync(path);
        }
      }
      resetDaemon();
      process.env.TMPDIR = join(dir, 'missing');
      for (const count of [120, 2200]) {
        const result = await tool.execute('unsaved', { command: `seq ${count}` }, undefined, undefined, { cwd: process.cwd() });
        assert.equal(result.details?.fullOutputPath, undefined);
        assert.match(assertBudget(result.content, 2048, 40), /full output could not be saved/);
        assert.equal(result.structuredContent.truncated, count > 2000);
      }
    }
  } finally {
    resetDaemon();
    for (const key of ['SUPERBASH_BIN', 'PI_FINAL_TOOL_BUDGET', 'TMPDIR']) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    if (existsSync(expired)) unlinkSync(expired);
    rmdirSync(dir);
  }
});

test('native bash spends its one budget on diagnostics and the exit remedy, not late notices or structured output', async () => {
  const { final, request } = await setup().call('superbash', { command: 'printf fixture' }, {
    content: [text('intro\n'.repeat(38) + '... omitted 74 lines ...\nfatal: keep this\n\nCommand exited with code 9')],
    details: { compression: { strategy: 'error_priority' } },
    structuredContent: { output: 'PRIVATE STRUCTURED COPY'.repeat(500) },
    isError: true,
  });
  const s = assertBudget(final.content, 2048, 40);
  assert.match(s, /fatal: keep this/);
  assert.match(s, /Command exited with code 9/);
  assert.doesNotMatch(s, /Cadence:/);
  assert.ok(final.structuredContent.output.includes('PRIVATE STRUCTURED COPY'));
  assert.doesNotMatch(JSON.stringify(request), /PRIVATE STRUCTURED COPY/);
  assert.deepEqual(request.map((part) => part.output), [s]);
});

test('the cadence hook admits one note, joined to the last text block, and only once', async () => {
  const g = setup();
  const read = await g.call('piread', { path: 'body.txt' }, {
    content: [text('y\n'.repeat(36))], details: { truncation: { outputLines: 37, truncated: false } }, isError: false,
  });
  assert.equal(read.final.content.length, 1, 'one text block, not a second allowance');
  const readText = assertBudget(read.final.content, 8192, 300);
  assert.match(readText, /^y\n/);
  assert.match(readText, /\nCadence: ~120 turns/);
  const second = await g.call('superbash', { command: 'printf c' }, {
    content: [text('z\n'.repeat(36))], isError: false,
  });
  assertBudget(second.final.content, 2048, 40);
  assert.doesNotMatch(outputText(second.final.content), /Cadence:/);
});

test('a clipped broad-profile result fails closed instead of certifying native spans it no longer shows', async () => {
  // Pre-trial piread could emit 100 lines / 8 KB while the trial profile's
  // ceiling is 40 lines / 2 KB. The gate must bound it to the trial budget and
  // drop the native span claim rather than certify lines it just cut.
  const page = Array.from({ length: 100 }, (_, i) => `${i + 1} ${'w'.repeat(39)}`).join('\n');
  const { final } = await setup().call('piread', { path: 'wide.txt' }, {
    content: [text(page)], details: { broadRead: { windows: [[1, 100]], totalLines: 400, nextOffset: 101 } }, isError: false,
  });
  const s = assertBudget(final.content, 2048, 40);
  assert.match(s, /read capped/);
  assert.deepEqual(final.details.finalRead, { windows: [], complete: false });
  assert.deepEqual(final.details.broadRead, { windows: [[1, 100]], totalLines: 400, nextOffset: 101 });
});

test('an empty hits placeholder certifies only the explicit window that was shown', async () => {
  const { final } = await setup().call('piread', { path: 'fixture.conf', offset: 22, limit: 3, hits: '' }, {
    content: [text('first row\nsecond row')], isError: false,
    details: { truncation: { outputLines: 2 } },
  });
  assert.deepEqual(final.details.finalRead, { windows: [[22, 23]], complete: false });
});

test('a clipped hits result points back at the pattern, not a sequential offset', async () => {
  // A dense fused read renders `N:line` rows plus a `[hits beyond window: …]`
  // footer and can exceed the trial read budget. It has no next offset to
  // resume from, so the cap must not send the model to `offset=1 and limit=1`.
  const hits = Array.from({ length: 120 }, (_, i) => 150 + i * 3);
  const rows = hits.map((n) => `${n}:${'pool=alpha '.repeat(10)}`).join('\n');
  assert.ok(Buffer.byteLength(rows) > 8192);
  const { final } = await setup().call('piread', { path: 'fixture.conf', hits: 'pool=alpha' }, {
    content: [text(`${rows}\n[hits beyond window: 512, 515, +265 more]`)], isError: false,
    details: { locate: { needle: 'pool=alpha', hits: [...hits, 512, 515], hitsTotal: 387, windows: [[138, 499]], totalLines: 420 } },
  });
  const s = assertBudget(final.content, 8192, 300);
  assert.match(s, /^150:pool=alpha/);
  assert.match(s, /… \[read capped: narrow hits with offset\/limit=null, or switch to an offset\/limit window with hits=null/);
  assert.doesNotMatch(s, /offset=\d+ and limit=|use byte slices/);
  assert.deepEqual(final.details.finalRead, { windows: [], complete: false });
});

test('fallback bash preserves the exit code and a private spill in one budget', async () => {
  const raw = 'error: ' + '🌍'.repeat(800) + '\n\nCommand exited with code 32';
  const { final } = await setup().call('bash', { command: 'printf fixture' }, {
    content: [text(raw)], isError: true,
  });
  const s = assertBudget(final.content, 2048, 40);
  assert.match(s, /^error:/);
  assert.match(s, /Command exited with code 32$/);
  assert.doesNotMatch(s, /\uFFFD/);
  const spill = /Full output: ([^\n]+)\]/.exec(s)?.[1];
  assert.ok(spill);
  assert.equal(final.details.fullOutputPath, spill);
  assert.match(s, /search the saved output for a specific diagnostic/);
  assert.doesNotMatch(s, /\b(?:superbash|piread|piedit|piwrite)\b/);
  try {
    assert.equal(statSync(spill).mode & 0o777, 0o600);
    assert.equal(readFileSync(spill, 'utf8'), raw);
  } finally { unlinkSync(spill); }
});

test('rebounding a native preview keeps one original receipt and the diagnostic', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'native-budget-receipt-'));
  const path = join(cwd, 'complete.log');
  const original = 'complete original output';
  writeFileSync(path, original, { mode: 0o600 });
  try {
    const lines = Array.from({ length: 70 }, (_, i) => 'test detail ' + i);
    const payload = [...lines, 'fatal: fixture diagnostic', '[Full output: ' + path + ']',
      '', 'Command exited with code 2'].join('\n');
    const { final, request } = await setup(cwd).call('superbash', { command: 'npm run build' }, {
      content: [text(payload)], isError: true, details: { compression: {}, fullOutputPath: path },
      structuredContent: { exit_code: 2 },
    });
    const preview = assertBudget(final.content, 2048, 40);
    assert.equal(preview.split(path).length, 2);
    assert.equal(final.details.fullOutputPath, path);
    assert.match(preview, /fatal: fixture diagnostic/);
    assert.match(preview, /search the saved output for a specific diagnostic/);
    assert.match(preview, /Command exited with code 2$/);
    assert.doesNotMatch(preview, /rerun/);
    assert.deepEqual(request.map((part) => part.output), [preview]);
    assert.equal(readFileSync(path, 'utf8'), original);
  } finally { unlinkSync(path); rmdirSync(cwd); }
});

test('default shell limiter reuses native recovery and keeps its metadata', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'legacy-budget-receipt-'));
  const path = join(cwd, 'complete.log');
  const original = 'complete original output';
  writeFileSync(path, original, { mode: 0o600 });
  const flag = process.env.PI_FINAL_TOOL_BUDGET;
  process.env.PI_FINAL_TOOL_BUDGET = '0';
  try {
    const payload = Array.from({ length: 70 }, (_, i) => 'test detail ' + i)
      .concat('[Full output: ' + path + ']').join('\n');
    const { final, request } = await setup(cwd).call('superbash', { command: 'npm run build' }, {
      content: [text(payload)], isError: false, details: { fullOutputPath: path },
    });
    const preview = outputText(final.content);
    assert.equal(preview.split(path).length, 2);
    assert.equal(final.details.fullOutputPath, path);
    assert.match(preview, /search the saved output for a specific diagnostic/);
    assert.deepEqual(request.map((part) => part.output), [preview]);
    assert.equal(readFileSync(path, 'utf8'), original);
  } finally {
    if (flag === undefined) delete process.env.PI_FINAL_TOOL_BUDGET;
    else process.env.PI_FINAL_TOOL_BUDGET = flag;
    unlinkSync(path);
    rmdirSync(cwd);
  }
});

test('when spilling fails, an oversized read still gives a targeted remedy', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'gate-no-spill-'));
  const blocked = join(cwd, 'not-a-directory');
  writeFileSync(blocked, '');
  const tmp = process.env.TMPDIR;
  process.env.TMPDIR = blocked;
  try {
    const { final } = await setup(cwd).call('piread', { path: 'fixture.txt', offset: 123 }, {
      content: [text('🌍'.repeat(3000))], isError: false,
    });
    const s = assertBudget(final.content, 8192, 300);
    assert.doesNotMatch(s, /spill:|\uFFFD/);
    assert.match(s, /offset=123 and limit=1; use byte slices/);
  } finally {
    if (tmp === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = tmp;
    unlinkSync(blocked);
    rmdirSync(cwd);
  }
});

test('a full broad-trial budget retains the native continuation and skips late notices', async () => {
  const payload = 'x\n'.repeat(39) + '[More lines in file. Use offset=40 to continue.]';
  const { final } = await setup().call('piread', { path: 'fixture.txt' }, {
    content: [text(payload)], details: { broadRead: { windows: [[1, 39]], totalLines: 100, nextOffset: 40 } }, isError: false,
  });
  assert.equal(assertBudget(final.content, 2048, 40), payload);
});

test('fallback read cap keeps image data and shares bytes across text blocks', async () => {
  const image = { type: 'image', data: 'abc', mimeType: 'image/png' };
  const { final } = await setup().call('piread', { path: 'fixture.png' }, {
    content: [text('first'), image, text('🌍'.repeat(3000))], isError: false,
  });
  const s = assertBudget(final.content, 8192, 300);
  assert.ok(final.content.includes(image));
  assert.match(s, /first/);
  assert.match(s, /capped/);
  assert.doesNotMatch(s, /\uFFFD/);
});

test('fallback cap does not certify omitted lines, live or after resume', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'gate-budget-test-'));
  const path = join(cwd, 'sample.txt');
  const body = ['visible anchor', ...Array.from({ length: 310 }, (_, i) => `line ${i}`), 'hidden anchor'].join('\n');
  writeFileSync(path, body);
  try {
    const live = setup(cwd);
    const { final, call } = await live.call('piread', { path }, {
      content: [text(body)], details: { truncation: { outputLines: 312, truncated: false } }, isError: false,
    });
    const capped = assertBudget(final.content, 8192, 300);
    assert.match(capped, /offset=300/);
    assert.equal(final.content.filter((b) => b.type === 'text').length, 1);
    assert.match(capped, /… \[read capped/);
    assert.doesNotMatch(capped, /Token Economy \(Re-read\)/);
    const resumed = setup(cwd, [
      { type: 'message', timestamp: new Date().toISOString(), message: { role: 'assistant', content: [{ ...call, type: 'toolCall', id: call.toolCallId, name: call.toolName, arguments: call.input }] } },
      { type: 'message', timestamp: new Date().toISOString(), message: final },
    ]);
    await resumed.start();
    for (const gate of [live, resumed]) {
      const edit = (oldText) => gate.call('piedit', { path, edits: [{ oldText, newText: 'changed' }] });
      assert.notEqual((await edit('visible anchor')).block?.block, true);
      assert.match((await edit('hidden anchor')).block?.reason ?? '', /Unread/);
      const remedy = await gate.call('piread', { path, offset: 312, limit: 1 }, {
        content: [text('hidden anchor')], isError: false,
      });
      assert.notEqual(remedy.block?.block, true);
      assert.notEqual((await edit('hidden anchor')).block?.block, true);
    }
  } finally {
    unlinkSync(path);
    rmdirSync(cwd);
  }
});
