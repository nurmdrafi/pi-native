// Phase 2 fixtures: the Phase 1 task shapes (same ids, oracles and schedule;
// the discovery and resume-edit prompts were reworded on 2026-12-04) on files
// wide enough that the default native profile (100 lines /
// 8,192 B) and the gate's read budget (300 lines / 8,192 B) both bind. Every
// line carries `pool=alpha` so a dense `hits` call exists for each fixture.
// Landmarks sit past the first head-tail page, so tasks need continuations,
// targeted windows or hits. Phase 1 stays off in both arms.
import { pathToFileURL } from 'node:url';
import { answerCase, editCase, fixture, numbered, schedule } from './phase1-replay-plan.mjs';

export { schedule };

/** Rerun of named tasks for `pairs` pairs each (replay step 2: repeat noisy
 * pairs with more than two runs per task). Pair n keeps the arm order it has
 * in the base schedule, so the order stays counterbalanced across pairs. */
export function repeatSchedule(ids, pairs) {
  if (!Number.isInteger(pairs) || pairs < 1) throw new Error(`pairs must be a positive integer, got ${pairs}`);
  const named = ids.map((id) => {
    const index = cases.findIndex(({ id: known }) => known === id);
    if (index < 0) throw new Error(`unknown task ${id}`);
    return [id, index];
  });
  return Array.from({ length: pairs }, (_, round) => named.flatMap(([id, index]) => {
    const first = (round + index) % 2;
    return [first, 1 - first].map((trial) => ({ pair: `${id}-${round + 1}`, id, trial }));
  })).flat();
}

const WIDTH = 420;
const line = (id, status = 'route=standby') => `${numbered(id)} ${status} pool=alpha weight=${id % 7} retry=true backlog=${(id * 13) % 97} lane=${'abcdefghij'[id % 10]} region=${id % 3 ? 'west' : 'east'} tier=standard`;
const exception = (id, color) => `${numbered(id)} exception: ${color} pool=alpha`;
const prompt = {
  // Reworded after the first paid run (2026-12-04) failed both tasks in
  // both arms for prompt reasons: the model guessed a promotion vocabulary
  // that the file does not use and gave up, and it appended a second
  // standby_workers line instead of finding the existing one. Fixtures and
  // oracles are unchanged; the landmarks still sit past the first page.
  discovery: 'Inspect routes.conf. Each entry line describes one endpoint. Two entry lines record the last promotion: one sets promoted_endpoint=<name> and one sets fallback_endpoint=<name>. Give the promoted endpoint name and then the fallback endpoint name, comma separated without spaces.',
  continuations: 'Review observations.log and list all exception values in file order, comma separated without spaces.',
  denseSparseHits: 'In inventory.txt, find the warehouse on stocked entry_046 and the warehouse on the only recalled entry. Give them in that order, comma separated without spaces.',
  debuggingWindow: 'Read the full diagnostic window from lines 40 through 160 of timeline.log before diagnosing. What is the drop between the two remaining-balance samples in that window? Give the positive integer.',
  multiAnchorEdit: 'In pipeline.conf, set ingest_timeout to 9, transform_timeout to 13, and publish_timeout to 17. Leave every other byte unchanged.',
  resumeInspect: 'Inspect workers.conf and report primary_workers. Do not modify files. Reply with exactly: RESULT <count>.',
  resumeEdit: 'Now set primary_workers to 5 and standby_workers to 3 in workers.conf. Both settings already exist there, one line each: change each existing line in place and leave every other byte unchanged. Do not add or remove lines.',
};

/** `standby_workers` sits in the omitted middle of the first page; the second
 * resume prompt must read it before the edit passes Anchor Guard. */
export const remedy = { offset: 210, limit: 1 };

export const cases = [
  answerCase('discovery', 'routes.conf', fixture(WIDTH, line, {
    312: `${numbered(312)} promoted_endpoint=birch pool=alpha`, 313: `${numbered(313)} fallback_endpoint=maple pool=alpha`,
  }), prompt.discovery, 'birch,maple'),
  answerCase('continuations', 'observations.log', fixture(WIDTH, line, {
    15: exception(15, 'amber'), 155: exception(155, 'violet'), 296: exception(296, 'copper'), 404: exception(404, 'silver'),
  }), prompt.continuations, 'amber,violet,copper,silver'),
  answerCase('dense-sparse-hits', 'inventory.txt', fixture(WIDTH,
    (id) => line(id, id >= 30 && id <= 59 ? 'stocked' : 'pending'), {
      46: `${numbered(46)} stocked warehouse=quartz pool=alpha`, 331: `${numbered(331)} recalled warehouse=cedar pool=alpha`,
    }), prompt.denseSparseHits, 'quartz,cedar'),
  answerCase('debugging-window', 'timeline.log', fixture(WIDTH, line, {
    51: `${numbered(51)} balance remaining=12 pool=alpha`, 60: `${numbered(60)} pool=alpha payload=${'🌍'.repeat(620)}`,
    112: `${numbered(112)} balance remaining=7 pool=alpha`,
  }), prompt.debuggingWindow, '5'),
  editCase('multi-anchor-edit', 'pipeline.conf', fixture(WIDTH, line, {
    14: 'ingest_timeout=8 pool=alpha', 196: 'transform_timeout=12 pool=alpha', 388: 'publish_timeout=16 pool=alpha',
  }), [prompt.multiAnchorEdit], [
    ['ingest_timeout=8 pool=alpha', 'ingest_timeout=9 pool=alpha'], ['transform_timeout=12 pool=alpha', 'transform_timeout=13 pool=alpha'], ['publish_timeout=16 pool=alpha', 'publish_timeout=17 pool=alpha'],
  ]),
  {
    ...editCase('resume-edit', 'workers.conf', fixture(WIDTH, line, {
      17: 'primary_workers=4 pool=alpha', 210: 'standby_workers=2 pool=alpha',
    }), [prompt.resumeInspect, prompt.resumeEdit], [
      ['primary_workers=4 pool=alpha', 'primary_workers=5 pool=alpha'], ['standby_workers=2 pool=alpha', 'standby_workers=3 pool=alpha'],
    ]),
    checkpoint: { reply: 'RESULT 4' },
  },
];

/** Scripted calls for the offline fixed pass, per fixture, in order: a full
 * read (head-tail compaction at the byte cap), a 121-line window, the same
 * window again (Token Economy note on a full body), and dense hits whose native
 * result exceeds 8,192 B. */
export const fixedCalls = [
  {},
  { offset: 150, limit: 121 },
  { offset: 150, limit: 121 },
  { hits: 'pool=alpha' },
];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Offline manifest only; it contains expected answers and must not reach the model.
  process.stdout.write(`${JSON.stringify({ flag: 'PI_FINAL_TOOL_BUDGET', schedule, cases, fixedCalls, remedy })}\n`);
}
