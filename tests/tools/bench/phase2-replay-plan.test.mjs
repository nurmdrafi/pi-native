import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cases, fixedCalls, remedy, repeatSchedule, schedule } from './phase2-replay-plan.mjs';
import { BASH_READ_CAPBYTES, READ_WINDOW_BYTES } from '../../../extensions/permission-gate/bounds.gen.ts';

const BIN = fileURLToPath(new URL('../../../bin/piread', import.meta.url));

// Landmarks the first native page must omit (forcing a follow-up) and must
// show (so the task is answerable after one targeted follow-up).
const expected = {
  discovery: { omitted: [312], shown: [] },
  continuations: { omitted: [155, 296], shown: [15, 404] },
  'dense-sparse-hits': { omitted: [331], shown: [] },
  'debugging-window': { omitted: [112], shown: [51], args: ['--offset', '40', '--limit', '121'] },
  'multi-anchor-edit': { omitted: [196, 388], shownText: ['ingest_timeout=8 pool=alpha'] },
  'resume-edit': { omitted: [210], shownText: ['primary_workers=4 pool=alpha'] },
};

const native = (path, args = []) => {
  const env = { ...process.env };
  delete env.PI_FINAL_TOOL_BUDGET;
  delete env.PI_READ_BROAD_TRIAL;
  const run = spawnSync(BIN, ['--path', path, ...args], { env, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
};

test('schedule reuses the Phase 1 pairs and every pick resolves to a Phase 2 case', () => {
  assert.equal(schedule.length, 24);
  assert.deepEqual([...new Set(schedule.map(({ id }) => id))].sort(), cases.map(({ id }) => id).sort());
  for (const round of [1, 2]) {
    for (const { id } of cases) {
      const picks = schedule.filter(({ pair }) => pair === `${id}-${round}`).map(({ trial }) => trial);
      assert.deepEqual(picks.sort(), [0, 1], `${id}-${round} must pair both arms`);
    }
  }
});

test('fixtures are ~420 lines of 90+ B, so a native page binds bytes and every line matches the dense hits token', () => {
  for (const { id, files } of cases) {
    const [[name, text]] = Object.entries(files);
    const lines = text.split('\n').length - 1;
    assert.equal(lines, 420, `${id}: ${name}`);
    const width = Buffer.byteLength(text) / lines;
    assert.ok(width >= 90 && lines * 90 > READ_WINDOW_BYTES, `${id}: ${name} averages ${width.toFixed(1)} B per line`);
    assert.equal(text.split('\n').filter((line) => line && !line.includes('pool=alpha')).length, 0, `${id}: every line matches pool=alpha`);
  }
  assert.deepEqual(fixedCalls.map((call) => Object.keys(call).join(',')), ['', 'offset,limit', 'offset,limit', 'hits']);
  assert.deepEqual(remedy, { offset: 210, limit: 1 });
});

test('the real binary omits the follow-up landmarks, shows the rest, and overruns dense hits natively', { skip: !existsSync(BIN) }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'pi-phase2-plan-'));
  for (const { id, files } of cases) {
    const [name, text] = Object.entries(files)[0];
    const path = join(dir, name);
    writeFileSync(path, text);
    const page = native(path, expected[id].args ?? []);
    const omitted = (page.compaction?.omissions ?? []).flatMap(({ startLine, endLine }) =>
      Array.from({ length: endLine - startLine + 1 }, (_, i) => startLine + i));
    const shown = new Set(page.content.split('\n').map((line) => Number(/^entry_(\d+)/.exec(line)?.[1])).filter(Number.isInteger));
    for (const line of expected[id].omitted) assert.ok(omitted.includes(line), `${id}: line ${line} must be omitted by the first page`);
    for (const line of expected[id].shownText ?? []) assert.ok(page.content.split('\n').includes(line), `${id}: "${line}" must be shown by the first page`);
    // Every first page lands within one late notice (~165 B) of the budget.
    const pageBytes = Buffer.byteLength(page.content);
    assert.ok(READ_WINDOW_BYTES - 200 < pageBytes && pageBytes <= READ_WINDOW_BYTES, `${id}: page is ${pageBytes} B`);
    const hits = native(path, ['--hits', 'pool=alpha']);
    // The hits window budgets raw row bytes, so the fixture with the 2.5 KB
    // payload line keeps fewer rows and stays under the budget; the other five
    // overrun natively.
    if (id !== 'debugging-window') {
      assert.ok(Buffer.byteLength(hits.content) > BASH_READ_CAPBYTES, `${id}: dense hits are ${Buffer.byteLength(hits.content)} B`);
    }
  }
});

test('a repeat schedule reruns named tasks pair by pair with alternating arm order, like the base schedule', () => {
  const ids = ['discovery', 'resume-edit'];
  const rerun = repeatSchedule(ids, 5);
  assert.equal(rerun.length, ids.length * 5 * 2);
  // Round by round, every task of a round before the next round.
  assert.deepEqual(rerun.slice(0, 4).map(({ pair }) => pair), ['discovery-1', 'discovery-1', 'resume-edit-1', 'resume-edit-1']);
  for (const id of ids) {
    const first = [];
    for (let n = 1; n <= 5; n++) {
      const picks = rerun.filter(({ pair }) => pair === `${id}-${n}`).map(({ trial }) => trial);
      assert.deepEqual([...picks].sort(), [0, 1], `${id}-${n} must pair both arms`);
      first.push(picks[0]);
    }
    // Pair n keeps the arm order it has in the base schedule (pair index + case index).
    assert.deepEqual(first, [1, 2, 3, 4, 5].map((n) => (n - 1 + cases.findIndex(({ id: c }) => c === id)) % 2));
  }
  assert.throws(() => repeatSchedule(['discovery', 'nope'], 3), /unknown task nope/);
  assert.throws(() => repeatSchedule(['discovery'], 0), /pairs must be a positive integer/);
});
