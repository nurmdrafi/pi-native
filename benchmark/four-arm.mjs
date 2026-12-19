// Live matched comparison. Requires a built local-main snapshot and Freehand's Python.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eventsFrom, metrics } from './head-to-head.mjs';
import { scopedTask } from './lib/task-scopes.mjs';
import { nativeShellConfig } from './lib/native-shell.mjs';
import { snapshotProtectedFiles, protectedFileEvidence } from './lib/protected-files.mjs';
import { prepareWorkdir } from './lib/workdir.mjs';
import { gradeWorkdir } from './lib/validate.mjs';
import { shellScopeEvidence } from './lib/shell-scope-evidence.mjs';
import { benchmarkLunaAccounting, LUNA_RATES } from './lib/luna-accounting.mjs';
import { codexMetrics, codexToolEvents } from './lib/codex-events.mjs';
import { resumeRows } from './lib/resume.mjs';
import { freehandDiagnostics, pairedRuns, summarizeRuns, taskCostInterval, taskLatencyInterval, testInvocations, toolDiagnostics, usageTotals } from './lib/run-stats.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const [scratch, main, python] = process.argv.slice(2);
if (![scratch, main, python].every(p => p && isAbsolute(p)))
  throw new Error('Usage: node benchmark/four-arm.mjs ABS_SCRATCH ABS_MAIN_SNAPSHOT ABS_FREEHAND_PYTHON');
const taskIds = (process.env.BENCH_TASKS ?? 'bugfix/t1,feature/t1,refactor/t1').split(',');
if (!taskIds.length || new Set(taskIds).size !== taskIds.length)
  throw new Error('Invalid BENCH_TASKS');
const tasks = taskIds.map(id => scopedTask(join(root, 'tasks'), id));
const available = ['freehand', 'freehand-pibash', 'freehand-bash', 'pi-main', 'pi-wrapper', 'codex', 'pi-wrapper-gated', 'pi-wrapper-minimal', 'pi-wrapper-conflict', 'pi-wrapper-verify', 'pi-main-sdk', 'pi-wrapper-post-edit', 'pi-wrapper-workspace', 'pi-wrapper-search-recovery', 'pi-wrapper-legacy-temp', 'pi-wrapper-legacy-edit', 'pi-wrapper-boundary', 'pi-wrapper-precision', 'pi-wrapper-exact', 'pi-wrapper-scope-plan', 'pi-wrapper-discovery'];
const arms = process.env.BENCH_ARMS ? process.env.BENCH_ARMS.split(',') : available.slice(0, 4);
if (!arms.length || new Set(arms).size !== arms.length || arms.some(arm => !available.includes(arm)))
  throw new Error('Invalid BENCH_ARMS');
const trials = Number(process.env.BENCH_TRIALS ?? 1);
if (!Number.isInteger(trials) || trials < 1 || trials > 5) throw new Error('Invalid BENCH_TRIALS (1–5)');
const rows = resumeRows(process.env.BENCH_RESUME_FROM, taskIds, arms, trials);
const batchId = rows[0]?.batchId ?? randomUUID();
const completedKeys = new Set(rows.map(row => JSON.stringify([row.task, row.arm, row.trial])));
for (const row of rows) console.log(JSON.stringify(row));
const model = 'gpt-6-luna';
const effort = 'low';
const nativeShell = nativeShellConfig(root);
if (!nativeShell.sha256 && arms.some(arm => arm === 'freehand-pibash' || arm.startsWith('pi-wrapper')))
  throw new Error(`Current superbash binary missing: ${nativeShell.path}`);
benchmark: for (let trial = 1; trial <= trials; trial++) for (const [index, task] of tasks.entries()) {
  const offset = (index + trial - 1) % arms.length;
  const order = [...arms.slice(offset), ...arms.slice(0, offset)];
  for (const arm of order) {
    if (completedKeys.has(JSON.stringify([task.id, arm, trial]))) continue;
    const { runDir, workDir } = prepareWorkdir(task.dir, scratch);
    const protectedFiles = snapshotProtectedFiles(join(task.dir, 'fixture'), workDir, task.allowedChanges);
    const env = { ...process.env, ...nativeShell.env,
      BENCH_BRIDGE_RECEIPT: join(runDir, 'bridge.jsonl'),
    };
    let cmd, args;
    if (arm === 'codex') {
      cmd = 'codex';
      args = ['exec', '--ephemeral', '--sandbox', 'workspace-write', '--no-subagents', '--model', model,
        '-c', 'model_reasoning_effort="low"', '--json', task.prompt];
    } else if (arm.startsWith('pi-')) {
      cmd = 'pi';
      args = [...(arm === 'pi-main' ? ['--agent-dir', main] : []),
        ...(arm === 'pi-wrapper-boundary' ? ['--extension', join(root, 'boundary-check-guidance.ts')] : []),
        ...(arm === 'pi-wrapper-precision' ? ['--extension', join(root, 'numeric-precision-guidance.ts')] : []),
        ...(arm === 'pi-wrapper-exact' ? ['--extension', join(root, 'exact-decimal-guidance.ts')] : []),
        ...(arm === 'pi-wrapper-scope-plan' ? ['--extension', join(root, 'scope-lifecycle-guidance.ts')] : []),
        ...(arm === 'pi-wrapper-discovery' ? ['--extension', join(root, 'test-discovery-guidance.ts')] : []),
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
      args = [...(arm === 'freehand-pibash' ? [join(root, 'lib', 'freehand-pibash-bridge.py')] : []),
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
    const codex = arm === 'codex';
    const normalized = codex ? codexToolEvents(events) : events;
    const m = codex ? codexMetrics(events) : metrics(piArm ? 'pi' : 'freehand', events);
    const accounting = codex ? {} : benchmarkLunaAccounting(arm, events);
    const baseGrade = gradeWorkdir(task, workDir);
    const shellScope = shellScopeEvidence(normalized, workDir);
    const protectedScope = protectedFileEvidence(protectedFiles, workDir);
    const grade = { pass: baseGrade.pass && shellScope.pass && protectedScope.pass,
      checks: [...baseGrade.checks, shellScope, protectedScope] };
    const tools = normalized.filter(e => e.type === (piArm || codex ? 'tool_execution_start' : 'tool_start'))
      .map(e => e.toolName ?? e.name);
    const row = { batchId, task: task.id, arm, trial, elapsedMs, exit: p.status, error: p.error?.code ?? null, testInvocations: testInvocations(normalized),
      ...m, ...accounting,
      ...(codex ? { toolErrors: null, gateBlocks: null } : piArm ? toolDiagnostics(events) : freehandDiagnostics(events)), tools, grade: grade.pass,
      scopePass: shellScope.pass && protectedScope.pass && (grade.checks.find(check => check.name === 'fixture-file-scope')?.pass ?? true),
      pass: p.status === 0 && m.completed && grade.pass, runDir };
    writeFileSync(join(runDir, 'comparison.json'), JSON.stringify({
      ...row, model, effort, pricing: { usdPerMillion: LUNA_RATES, maxInputTokens: 272000 },
      configuredSuperbashSha256: nativeShell.sha256, checks: grade.checks,
    }, null, 2) + '\n', { mode: 0o600 });
    rows.push(row);
    console.log(JSON.stringify({ event: 'result', ...row }));
    // A failed CLI startup or incomplete response invalidates the comparison.
    // Stop before spending on the remaining arms and tasks.
    if ((p.status !== 0 || !m.completed) && !(p.error?.code === 'ETIMEDOUT' &&
        process.env.BENCH_CONTINUE_TIMEOUTS === '1')) {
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
    total: group.length, meanMs: group.length ? Math.round(group.reduce((s, r) => s + r.elapsedMs, 0) / group.length) : null,
    scopeViolations: group.filter(r => r.scopePass === false).length,
    toolErrors: group.length && group.every(r => typeof r.toolErrors === 'number') ? group.reduce((s, r) => s + r.toolErrors, 0) : null,
    gateBlocks: group.length && group.every(r => typeof r.gateBlocks === 'number') ? group.reduce((s, r) => s + r.gateBlocks, 0) : null,
    ...usageTotals(group) }));
}
for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++) {
  console.log(JSON.stringify({ event: 'paired', batchId, left: arms[i], right: arms[j], ...pairedRuns(rows, arms[i], arms[j]),
    taskCost: taskCostInterval(rows, arms[i], arms[j]), taskLatency: taskLatencyInterval(rows, arms[i], arms[j]) }));
}
