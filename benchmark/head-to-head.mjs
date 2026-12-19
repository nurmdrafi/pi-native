#!/usr/bin/env node
// Live, sequential Pi/Freehand comparison. Workdirs and records are retained.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverTasks, getTask } from './lib/manifests.mjs';
import { prepareWorkdir } from './lib/workdir.mjs';
import { gradeWorkdir } from './lib/validate.mjs';
import { tokenCount, usageTotals } from './lib/run-stats.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));

export function eventsFrom(text) {
  return text.split('\n').filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(Boolean);
}

export function metrics(arm, events) {
  if (arm === 'freehand') {
    const result = events.findLast((event) => event.type === 'result');
    return { completed: result?.status === 'done', inputTokens: tokenCount(result?.usage?.input_tokens),
      outputTokens: tokenCount(result?.usage?.output_tokens), toolCalls: tokenCount(result?.usage?.tool_calls) };
  }
  const messages = events.filter((event) => event.type === 'message_end' && event.message?.role === 'assistant')
    .map((event) => event.message);
  const usage = messages.map((message) => message.usage).filter(Boolean);
  const completeUsage = usage.length > 0 && usage.length === messages.length;
  const sum = keys => {
    if (!completeUsage) return null;
    let total = 0;
    for (const u of usage) for (const [index, key] of keys.entries()) {
      const value = u[key] === undefined && index > 0 ? 0 : tokenCount(u[key]);
      if (value === null) return null;
      total += value;
    }
    return tokenCount(total);
  };
  return { completed: messages.at(-1)?.stopReason === 'stop',
    inputTokens: sum(['input', 'cacheRead', 'cacheWrite']), outputTokens: sum(['output']),
    toolCalls: events.filter((event) => event.type === 'tool_execution_start').length };
}

// Compare file bytes and mode to the frozen fixture, not Git status or HEAD.
// This also sees changes committed by an agent and never follows symlinks.
export function snapshot(root) {
  const files = new Map();
  function visit(dir, prefix = '') {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!prefix && entry.name === '.git') continue;
      const path = join(dir, entry.name), name = prefix + entry.name, stat = lstatSync(path);
      if (stat.isDirectory()) { files.set(`${name}/`, `directory:${stat.mode & 0o777}`); visit(path, `${name}/`); continue; }
      files.set(name, stat.isFile()
        ? `file:${stat.mode & 0o777}:${createHash('sha256').update(readFileSync(path)).digest('hex')}`
        : stat.isSymbolicLink() ? `symlink:${readlinkSync(path)}` : `non-file:${stat.mode}`);
    }
  }
  visit(root);
  return files;
}

export function changedPaths(before, after) {
  return [...new Set([...before.keys(), ...after.keys()])].filter((path) => before.get(path) !== after.get(path)).sort();
}

function runOne(task, arm, trial, root) {
  const { runId, runDir, workDir } = prepareWorkdir(task.dir, root);
  const before = snapshot(join(task.dir, 'fixture'));
  const command = arm === 'pi' ? 'pi' : 'freehand';
  const args = arm === 'pi'
    ? ['--no-session', '--provider', 'openai-codex', '--model', 'gpt-6-luna', '--thinking', 'low', '--mode', 'json', '-p', task.prompt]
    : ['--provider', 'openai-responses', '--model', 'gpt-6-luna', '--effort', 'low', '--json', '-p', task.prompt];
  console.log(JSON.stringify({ event: 'start', task: task.id, arm, trial, runId }));
  const start = performance.now();
  const child = spawnSync(command, args, { cwd: workDir, encoding: 'utf8', timeout: 180_000, maxBuffer: 32 * 1024 * 1024 });
  const elapsedMs = Math.round(performance.now() - start);
  const stdout = child.stdout ?? '', stderr = child.stderr ?? '';
  writeFileSync(join(runDir, `${arm}.jsonl`), stdout, { flag: 'wx', mode: 0o600 });
  writeFileSync(join(runDir, `${arm}.stderr`), stderr, { flag: 'wx', mode: 0o600 });
  const m = metrics(arm, eventsFrom(stdout));
  const grade = gradeWorkdir(task, workDir);
  const changes = changedPaths(before, snapshot(workDir));
  const record = { task: task.id, arm, trial, runId, elapsedMs, exitCode: child.status,
    timedOut: child.error?.code === 'ETIMEDOUT', ...m, validatorPass: grade.pass,
    pass: child.status === 0 && m.completed === true && grade.pass, changes, checks: grade.checks };
  writeFileSync(join(runDir, 'comparison.json'), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ event: 'result', ...record }));
  return record;
}

export function main(argv) {
  const [root, trialsArg = '1'] = argv;
  const trials = Number(trialsArg);
  if (!root || !isAbsolute(root) || !lstatSync(root).isDirectory() || !Number.isInteger(trials) || trials < 1 || trials > 10)
    throw new Error('Usage: node benchmark/head-to-head.mjs EXISTING_ABSOLUTE_RUNS_DIR [TRIALS_1_TO_10]');
  const tasksDir = join(ROOT, 'tasks');
  const tasks = discoverTasks(tasksDir).map(({ id }) => getTask(tasksDir, id));
  const records = [];
  for (let trial = 1; trial <= trials; trial++) for (const [index, task] of tasks.entries()) {
    const arms = (trial + index) % 2 ? ['pi', 'freehand'] : ['freehand', 'pi'];
    for (const arm of arms) records.push(runOne(task, arm, trial, root));
  }
  for (const arm of ['pi', 'freehand']) {
    const rows = records.filter((record) => record.arm === arm);
    const successful = rows.filter((record) => record.pass);
    const mean = successful.length ? Math.round(successful.reduce((n, r) => n + r.elapsedMs, 0) / successful.length) : null;
    console.log(JSON.stringify({ event: 'summary', arm, pass: successful.length, trials: rows.length,
      meanSuccessfulMs: mean, inputTokens: usageTotals(rows).inputTokens,
      inputTokensMissing: rows.filter((r) => r.inputTokens === null).length }));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
