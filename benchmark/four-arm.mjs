// Live matched comparison. Requires a built local-main snapshot and Freehand's Python.
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eventsFrom, metrics } from './head-to-head.mjs';
import { scopedTask } from './lib/task-scopes.mjs';
import { prepareWorkdir } from './lib/workdir.mjs';
import { gradeWorkdir } from './lib/validate.mjs';
import { shellScopeEvidence } from './lib/shell-scope-evidence.mjs';
import { freehandDiagnostics, pairedRuns, summarizeRuns, taskCostInterval, testInvocations, toolDiagnostics } from './lib/run-stats.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const [scratch, main, python] = process.argv.slice(2);
if (![scratch, main, python].every(p => p && isAbsolute(p)))
  throw new Error('Usage: node benchmark/four-arm.mjs ABS_SCRATCH ABS_MAIN_SNAPSHOT ABS_FREEHAND_PYTHON');
const taskIds = (process.env.BENCH_TASKS ?? 'bugfix/t1,feature/t1,refactor/t1').split(',');
if (!taskIds.length || new Set(taskIds).size !== taskIds.length)
  throw new Error('Invalid BENCH_TASKS');
const tasks = taskIds.map(id => scopedTask(join(root, 'tasks'), id));
const available = ['freehand', 'freehand-pibash', 'freehand-bash', 'pi-main', 'pi-wrapper', 'pi-wrapper-gated', 'pi-wrapper-minimal', 'pi-wrapper-conflict', 'pi-wrapper-verify', 'pi-main-sdk', 'pi-wrapper-post-edit', 'pi-wrapper-workspace', 'pi-wrapper-search-recovery', 'pi-wrapper-legacy-temp', 'pi-wrapper-legacy-edit'];
const arms = process.env.BENCH_ARMS ? process.env.BENCH_ARMS.split(',') : available.slice(0, 4);
if (!arms.length || new Set(arms).size !== arms.length || arms.some(arm => !available.includes(arm)))
  throw new Error('Invalid BENCH_ARMS');
const trials = Number(process.env.BENCH_TRIALS ?? 1);
if (!Number.isInteger(trials) || trials < 1 || trials > 5) throw new Error('Invalid BENCH_TRIALS (1–5)');
const rows = [];
const batchId = randomUUID();
const model = 'gpt-6-luna';
const effort = 'low';
const pibashPath = join(root, '../rust-tools/target/release/pibash');
const configuredPibashSha256 = existsSync(pibashPath)
  ? createHash('sha256').update(readFileSync(pibashPath)).digest('hex') : null;
function accounting(piArm, events) {
  if (!piArm) {
    const usage = events.findLast(e => e.type === 'result')?.usage;
    return { cachedInput: usage?.cached_tokens ?? null, estimatedUsd: usage?.cost_usd ?? null };
  }
  const messages = events.filter(e => e.type === 'message_end' && e.message?.role === 'assistant');
  const usage = messages.map(e => e.message.usage).filter(Boolean);
  const sum = (read) => usage.length && usage.length === messages.length && usage.every(u => typeof read(u) === 'number')
    ? usage.reduce((n, u) => n + read(u), 0) : null;
  return { cachedInput: sum(u => u.cacheRead), estimatedUsd: sum(u => u.cost?.total) };
}
benchmark: for (let trial = 1; trial <= trials; trial++) for (const [index, task] of tasks.entries()) {
  const offset = (index + trial - 1) % arms.length;
  const order = [...arms.slice(offset), ...arms.slice(0, offset)];
  for (const arm of order) {
    const { runDir, workDir } = prepareWorkdir(task.dir, scratch);
    const env = { ...process.env, BENCH_PIBASH: pibashPath,
      BENCH_BRIDGE_RECEIPT: join(runDir, 'bridge.jsonl'),
      PI_BASH_BIN: pibashPath };
    let cmd, args;
    if (arm.startsWith('pi-')) {
      cmd = 'pi';
      args = [...(arm === 'pi-main' ? ['--agent-dir', main] : []),
        ...(arm.startsWith('pi-wrapper-gated') ? ['--extension', join(root, '../extensions/permission-gate/index.ts')] : []),
        ...(arm === 'pi-wrapper-minimal' ? ['--extension', join(root, 'minimal-pibash-guidance.ts')] : []),
        ...(arm === 'pi-wrapper-conflict' ? ['--extension', join(root, 'continue-after-conflict.ts')] : []),
        ...(arm === 'pi-wrapper-verify' ? ['--extension', join(root, 'verify-after-edit.ts')] : []),
        ...(arm === 'pi-wrapper-post-edit' ? ['--extension', join(root, 'post-edit-verification.ts')] : []),
        ...(arm === 'pi-wrapper-search-recovery' ? ['--extension', join(root, 'partial-search-recovery.ts')] : []),
        ...(arm === 'pi-wrapper-legacy-temp' ? ['--extension', join(root, 'legacy-temp-guidance.ts')] : []),
        ...(arm === 'pi-wrapper-legacy-edit' ? ['--extension', join(root, 'legacy-edit-guidance.ts')] : []),
        ...(arm === 'pi-wrapper-workspace' ? ['--append-system-prompt',
          'Keep scratch files inside the task workspace. For patches, prefer a quoted heredoc over a temporary file.'] : []),
        '--no-session', '--provider', 'openai-codex',
        '--model', model, '--thinking', effort, '--mode', 'json', '-p', task.prompt];
      if (arm === 'pi-main-sdk') {
        cmd = process.execPath;
        args = [join(root, 'pi-main-sdk.mjs'), main, task.prompt];
      }
    } else {
      cmd = arm === 'freehand-pibash' ? python : 'freehand';
      args = [...(arm === 'freehand-pibash' ? [join(root, 'freehand-pibash-bridge.py')] : []),
        '--provider', 'openai-responses', '--model', model, '--effort', effort, '--json', '-p', task.prompt];
    }
    console.log(JSON.stringify({ event: 'start', batchId, task: task.id, arm, trial }));
    const start = performance.now();
    const p = spawnSync(cmd, args, { cwd: workDir, env, encoding: 'utf8',
      timeout: 150000, maxBuffer: 32 * 1024 * 1024 });
    const elapsedMs = Math.round(performance.now() - start);
    const stdout = p.stdout ?? '';
    writeFileSync(join(runDir, 'events.jsonl'), stdout, { flag: 'wx', mode: 0o600 });
    writeFileSync(join(runDir, 'stderr.log'), p.stderr ?? '', { flag: 'wx', mode: 0o600 });
    const events = eventsFrom(stdout);
    const piArm = arm.startsWith('pi-');
    const m = metrics(piArm ? 'pi' : 'freehand', events);
    const baseGrade = gradeWorkdir(task, workDir);
    const shellScope = shellScopeEvidence(events, workDir);
    const grade = { pass: baseGrade.pass && shellScope.pass,
      checks: [...baseGrade.checks, shellScope] };
    const tools = events.filter(e => e.type === (piArm ? 'tool_execution_start' : 'tool_start'))
      .map(e => e.toolName ?? e.name);
    const row = { batchId, task: task.id, arm, trial, elapsedMs, exit: p.status, error: p.error?.code ?? null, testInvocations: testInvocations(events),
      ...m, ...accounting(piArm, events), ...(piArm ? toolDiagnostics(events) : freehandDiagnostics(events)), tools, grade: grade.pass,
      scopePass: shellScope.pass && (grade.checks.find(check => check.name === 'fixture-file-scope')?.pass ?? true),
      pass: p.status === 0 && m.completed && grade.pass, runDir };
    writeFileSync(join(runDir, 'comparison.json'), JSON.stringify({
      ...row, model, effort, configuredPibashSha256, checks: grade.checks,
    }, null, 2) + '\n', { mode: 0o600 });
    rows.push(row);
    console.log(JSON.stringify({ event: 'result', ...row }));
    // A failed CLI startup or incomplete response invalidates the comparison.
    // Stop before spending on the remaining arms and tasks.
    if (p.status !== 0 || !m.completed) {
      console.error('Benchmark stopped after an incomplete harness run. Inspect stderr in ' + runDir);
      process.exitCode = 1;
      break benchmark;
    }
  }
}
for (const arm of arms) {
  const group = rows.filter(r => r.arm === arm);
  console.log(JSON.stringify({ event: 'summary', batchId, arm, passes: group.filter(r => r.pass).length,
    ...summarizeRuns(group),
    total: group.length, meanMs: Math.round(group.reduce((s, r) => s + r.elapsedMs, 0) / group.length),
    scopeViolations: group.filter(r => r.scopePass === false).length,
    toolErrors: group.every(r => typeof r.toolErrors === 'number') ? group.reduce((s, r) => s + r.toolErrors, 0) : null,
    gateBlocks: group.every(r => typeof r.gateBlocks === 'number') ? group.reduce((s, r) => s + r.gateBlocks, 0) : null,
    inputTokens: group.reduce((s, r) => s + (r.inputTokens ?? 0), 0),
    cachedInput: group.every(r => r.cachedInput !== null) ? group.reduce((s, r) => s + r.cachedInput, 0) : null,
    estimatedUsd: group.every(r => r.estimatedUsd !== null) ? group.reduce((s, r) => s + r.estimatedUsd, 0) : null,
    missingUsage: group.filter(r => r.inputTokens === null).length }));
}
for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++) {
  console.log(JSON.stringify({ event: 'paired', batchId, left: arms[i], right: arms[j], ...pairedRuns(rows, arms[i], arms[j]),
    taskCost: taskCostInterval(rows, arms[i], arms[j]) }));
}
