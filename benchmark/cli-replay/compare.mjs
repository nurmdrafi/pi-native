import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { replayTasks } from './fixtures.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const tasks = Object.keys(replayTasks);
const arms = ['pi-native-scripted', 'claude-scripted'];
const expected = {
  'pi-native-scripted': ['superbash', 'superbash', 'superbash'],
  'claude-scripted': ['Read', 'Edit', 'Bash'],
};

function parseResult(row, task, arm) {
  assert.equal(row?.model, 'scripted, no inference');
  assert.equal(row.grade?.task, task);
  assert.equal(row.grade?.arm, arm);
  assert.equal(row.grade?.pass, true);
  assert.deepEqual(row.grade.checks.map(({ name }) => name).sort(),
    ['fixture-file-scope', 'tests-green', 'tests-unmodified'], 'unexpected shared grader checks');
  assert.ok(row.grade.checks.every(({ pass }) => pass === true), 'each shared grader check must pass');
  assert.deepEqual(row.toolText.map(({ tool }) => tool), expected[arm], 'unexpected tool sequence');
  assert.ok(row.toolText.every(({ bytes }) => Number.isSafeInteger(bytes) && bytes >= 0), 'invalid tool-text size');
  if (row.processMs !== undefined) {
    assert.ok(Number.isFinite(row.processMs) && row.processMs > 0, 'invalid process duration');
  }
  if (row.milestonesMs !== undefined) {
    assert.ok(Array.isArray(row.milestonesMs) && row.milestonesMs.length === expected[arm].length + 1,
      'invalid scripted-provider milestone count');
    assert.ok(row.milestonesMs.every((value, i, list) =>
      Number.isFinite(value) && value >= (list[i - 1] ?? 0) && value <= row.processMs),
    'invalid scripted-provider milestone order');
  }
  return { bytes: row.toolText.map(({ bytes }) => bytes), processMs: row.processMs, milestonesMs: row.milestonesMs };
}

function median(samples) {
  const ascending = [...samples].sort((a, b) => a - b);
  const i = Math.floor(ascending.length / 2);
  return ascending.length % 2 ? ascending[i] : (ascending[i - 1] + ascending[i]) / 2;
}

export function compare(runs, run) {
  assert.ok(Number.isInteger(runs) && runs >= 1 && runs <= 30, 'runs must be an integer from 1 to 30');
  const measurements = [];
  for (const task of tasks) {
    const samples = new Map(arms.map((arm) => [arm, []]));
    for (let i = 0; i < runs; i++) {
      const order = (i + tasks.indexOf(task)) % 2 === 0 ? arms : [...arms].reverse();
      for (const arm of order) {
        samples.get(arm).push(parseResult(run(task, arm), task, arm));
      }
    }
    const summarize = (arm) => {
      const rows = samples.get(arm);
      return {
        arm, passed: rows.length, callsPerRun: expected[arm].length,
        medianToolTextBytes: Object.fromEntries(expected[arm].map((tool, i) =>
          [(arm === 'pi-native-scripted' ? ['read', 'edit', 'test'][i] : tool), median(rows.map((row) => row.bytes[i]))])),
        medianTotalToolTextBytes: median(rows.map((row) => row.bytes.reduce((sum, bytes) => sum + bytes, 0))),
        ...(rows.every((row) => row.processMs !== undefined) ? {
          processWall: {
            medianMs: median(rows.map((row) => row.processMs)),
            maxMs: Math.max(...rows.map((row) => row.processMs)),
            samplesMs: rows.map((row) => row.processMs),
            ...(rows.every((row) => row.milestonesMs) ? {
              medianMilestonesMs: [0, 1, 2, 3].map(i => median(rows.map((row) => row.milestonesMs[i]))),
              samplesMilestonesMs: rows.map((row) => row.milestonesMs),
            } : {}),
          },
        } : {}),
      };
    };
    const [pi, claude] = arms.map(summarize);
    measurements.push({ task, pi, claude, piReductionPercent: claude.medianTotalToolTextBytes
      ? Math.round(1000 * (1 - pi.medianTotalToolTextBytes / claude.medianTotalToolTextBytes)) / 10
      : null });
  }
  return { schema: 'cli-replay-comparison/2', runsPerTaskPerArm: runs,
    boundary: 'scripted provider tool-result text, UTF-8 bytes; no inference or billed tokens',
    measurements };
}

function main(argv) {
  const [binary, count = '3'] = argv;
  assert.ok(process.platform === 'darwin' && binary && isAbsolute(binary) && argv.length <= 2,
    'Usage on macOS: node benchmark/cli-replay/compare.mjs /absolute/path/to/claude [runs: 1..30]');
  accessSync(binary, constants.X_OK);
  const result = compare(Number(count), (task, arm) => {
    const args = arm === 'claude-scripted' ? ['claude.mjs', binary, task] : ['pi-native.mjs', task];
    const execution = spawnSync(process.execPath, [join(here, args[0]), ...args.slice(1)], {
      encoding: 'utf8', timeout: 30000,
    });
    if (execution.error || execution.status !== 0) {
      throw new Error(`${arm} ${task} failed: ${execution.error ?? execution.stderr.trim().slice(0, 1500)}`);
    }
    return JSON.parse(execution.stdout);
  });
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
