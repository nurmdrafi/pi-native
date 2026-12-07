// Phase 2 matched replay: the Phase 1 runner with PI_FINAL_TOOL_BUDGET as the
// only difference between arms (the Phase 1 profile stays off in both).
//   --preflight  Pi startup in both arms, RPC state query only
//   --smoke      offline, scripted local provider: fixed calls over every
//                fixture plus the resume task, both arms
//   --run        paid batch from phase2-replay-plan.mjs; never loads the smoke
//                --only=<task,...> --pairs=<n>  rerun those tasks for n pairs
//                each (replay step 2: repeat noisy pairs, more than two runs)
import { accessSync, appendFileSync, constants, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preflight, replayEnv as phase1Env, strictJsonLines, task } from './phase1-replay.mjs';
import { cases, remedy, repeatSchedule, schedule } from './phase2-replay-plan.mjs';
import { collectMetrics } from './phase2-replay-metrics.mjs';

export { strictJsonLines };

export const flag = 'PI_FINAL_TOOL_BUDGET';
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const binaries = ['piedit', 'piread'].map((name) => join(repo, 'bin', name));
const local = { model: 'local-smoke', provider: 'phase2-replay-local' };
const smoke = fileURLToPath(new URL('./phase2-replay-smoke.ts', import.meta.url));
// Extra environment for the scripted provider; empty for preflight and --run.
let script = {};

export function replayEnv(base, trial, fixture) {
  const env = phase1Env(base, 0, fixture);
  delete env.PI_FINAL_TOOL_BUDGET;
  if (trial) env.PI_FINAL_TOOL_BUDGET = '1';
  return env;
}

export const lineCounts = (scenario) =>
  Object.fromEntries(Object.entries(scenario.files).map(([name, text]) => [name, text.split('\n').length - 1]));

const hooksFor = (scenario) => ({
  armEnv: (base, trial, fixture) => ({ ...replayEnv(base, trial, fixture), ...script }),
  collect: (entries) => collectMetrics(entries, { lineCounts: lineCounts(scenario) }),
  smoke,
});

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const overruns = (items) => items.filter(({ overrun }) => overrun)
  .map(({ tool, bytes, lines, budget, notices }) => ({ tool, bytes, lines, budget, notices }));

function smokeRun(root, workspace) {
  let index = 0;
  const summary = [];
  for (const scenario of cases) {
    // The fixed script answers "Done" and never edits: only the untouched files are checked.
    const single = { ...scenario, prompts: [scenario.prompts[0]], expected: { files: {} }, checkpoint: undefined };
    for (const trial of [0, 1]) {
      script = { PI_REPLAY_SCRIPT: 'fixed' };
      const outcome = task(root, workspace, single, { trial }, index++, local, hooksFor(scenario));
      const items = outcome.stages.at(-1)?.metrics.results ?? [];
      const reads = items.filter(({ tool }) => tool === 'piread');
      if (!outcome.passed || reads.length !== 4 || reads.some(({ error }) => error)) {
        throw new Error(`Fixed pass failed for ${scenario.id} trial=${trial}`);
      }
      summary.push({ id: scenario.id, trial, overruns: overruns(items),
        reads: reads.map(({ bytes, lines, notices, certified, followUp }) => ({ bytes, lines, notices, certified, followUp })) });
      if (trial && (items.some(({ overrun }) => overrun) || !reads.slice(0, 3).every(({ certified }) => certified))) {
        throw new Error(`Trial arm must fit every result and certify plain reads on ${scenario.id}: ${JSON.stringify(summary.at(-1))}`);
      }
      if (!trial && !items.some(({ overrun }) => overrun)) {
        throw new Error(`Control arm never overran on ${scenario.id}; the fixture does not exercise the budget`);
      }
    }
  }
  const scenario = cases.find(({ id }) => id === 'resume-edit');
  for (const trial of [0, 1]) {
    script = { PI_REPLAY_SCRIPT: 'resume', PI_REPLAY_REMEDY: `${remedy.offset},${remedy.limit}` };
    const outcome = task(root, workspace, scenario, { trial }, index++, local, hooksFor(scenario));
    const items = outcome.stages.flatMap(({ metrics }) => metrics.results);
    const blocked = items.filter(({ tool, error }) => tool === 'piedit' && error);
    const remedyRead = items.some(({ tool, error, args }) => tool === 'piread' && !error && args.offset === remedy.offset && args.limit === remedy.limit);
    summary.push({ id: scenario.id, trial, passed: outcome.passed, overruns: overruns(items), blocks: blocked.map(({ reason }) => reason.slice(0, 40)) });
    // Both arms: the omitted anchor must block once and the targeted read must
    // unblock the edit (resume hydration honors compaction omissions since
    // 2026-12-04 in the legacy path too). Only the trial arm must also fit
    // every result.
    if (!outcome.passed || (trial && items.some(({ overrun }) => overrun)) ||
        blocked.length !== 1 || !blocked[0].reason.startsWith('Anchor Guard (Unread):') || !remedyRead) {
      throw new Error(`Offline resume smoke failed for trial=${trial}: ${JSON.stringify(summary.at(-1))}`);
    }
  }
  script = {};
  writeFileSync(join(root, 'smoke.json'), JSON.stringify(summary, null, 1), { flag: 'wx', mode: 0o600 });
  for (const row of summary) {
    console.log(`${row.id} trial=${row.trial}: ${row.overruns.length} overrun(s) ${row.reads ? row.reads.map(({ bytes, lines, notices, certified }) => `${bytes}B/${lines}L${notices.length ? ' +' + notices.join('+') : ''}${certified ? ' certified' : ''}`).join(' | ') : `${row.passed ? 'pass' : 'FAIL'}, ${row.blocks.length} block(s)`}`);
  }
  console.log('Offline smoke passed for both arms');
}

const usage = 'Usage: node tests/tools/bench/phase2-replay.mjs --preflight | --smoke | --run [--only=<task,...> --pairs=<n>]';

/** `--only` and `--pairs` go together after `--run`. Three pairs is the floor:
 * a rerun exists to exceed the two runs per task of the first batch. */
export function parseRunArgs(argv) {
  const [mode, ...rest] = argv;
  if (!['--preflight', '--smoke', '--run'].includes(mode)) throw new Error(usage);
  if (!rest.length) return mode === '--run' ? { mode: 'run' } : { mode: mode.slice(2) };
  if (mode !== '--run' || rest.length !== 2) throw new Error(`${usage} (--only and --pairs go together, after --run)`);
  const named = /^--only=([\w-]+(?:,[\w-]+)*)$/.exec(rest.find((arg) => arg.startsWith('--only=')) ?? '')?.[1].split(',');
  const size = /^--pairs=(\d+)$/.exec(rest.find((arg) => arg.startsWith('--pairs=')) ?? '')?.[1];
  if (!named || !size) throw new Error(usage);
  if (new Set(named).size !== named.length) throw new Error(`--only names a task twice: ${rest.join(' ')}`);
  for (const id of named) if (!cases.some(({ id: known }) => known === id)) throw new Error(`unknown task ${id}`);
  if (Number(size) < 3) throw new Error('--pairs must be at least 3: the first batch already has two runs per task');
  return { mode: 'run', ids: named, pairs: Number(size) };
}

function main(argv) {
  const { mode, ids, pairs } = parseRunArgs(argv);
  const picks = ids ? repeatSchedule(ids, pairs) : schedule;
  if (process.env.PI_SUBAGENT_NAME) throw new Error('Run replay from the primary session');
  for (const binary of binaries) accessSync(binary, constants.X_OK);
  const workspaceRoot = mkdtempSync(join(tmpdir(), 'pi-phase2-replay-'));
  const workspace = join(workspaceRoot, 'workspace');
  mkdirSync(workspace);
  console.log(`Replay artifacts: ${workspaceRoot}`);
  if (mode === 'smoke') { smokeRun(workspaceRoot, workspace); return; }
  preflight(workspaceRoot, workspace, { armEnv: hooksFor(cases[0]).armEnv, flag });
  console.log(`Startup preflight passed: both arms differ only in ${flag}, no model calls`);
  if (mode !== 'run') return;
  const log = join(workspaceRoot, 'runs.ndjson');
  const record = (entry) => appendFileSync(log, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
  const git = (...args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8' }).stdout;
  record({ type: 'setup', flag, phase1: 'off', model: 'gpt-6-luna', provider: 'openai-codex', thinking: 'low',
    revision: git('rev-parse', 'HEAD').trim(), diffSha256: createHash('sha256').update(git('diff', 'HEAD')).digest('hex'),
    binaries: binaries.map((path) => ({ path, sha256: sha256(path) })), cap: picks.length,
    ...(ids ? { rerun: { ids, pairs } } : {}) });
  for (const [index, pick] of picks.entries()) {
    record({ type: 'started', index, ...pick });
    try {
      const scenario = cases.find(({ id }) => id === pick.id);
      const result = task(workspaceRoot, workspace, scenario, pick, index, undefined, hooksFor(scenario));
      record({ type: 'finished', index, ...result });
      console.log(`${index + 1}/${schedule.length} ${pick.pair} trial=${pick.trial}: ${result.passed ? 'pass' : 'fail'}`);
    } catch (error) {
      record({ type: 'error', index, error: error.message });
      throw error; // Stop on infrastructure failure; do not silently rerun.
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
