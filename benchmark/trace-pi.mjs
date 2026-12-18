// Live, synthetic-task trace. Raw output stays in the private scratch directory.
import { spawn } from 'node:child_process';
import { createWriteStream, writeFileSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { scopedTask } from './lib/task-scopes.mjs';
import { prepareWorkdir } from './lib/workdir.mjs';
import { gradeWorkdir } from './lib/validate.mjs';
import { createTimeline } from './lib/trace-timeline.mjs';
import { shellScopeEvidence } from './lib/shell-scope-evidence.mjs';
import { eventsFrom, metrics } from './head-to-head.mjs';
import { fileURLToPath } from 'node:url';

const [scratch, approval, ...ids] = process.argv.slice(2);
if (!scratch || !isAbsolute(scratch) || approval !== '--run-approved-luna' || !ids.length)
  throw new Error('Usage: node benchmark/trace-pi.mjs ABS_SCRATCH --run-approved-luna TASK...');
const tasksRoot = fileURLToPath(new URL('./tasks', import.meta.url));
const tasks = ids.map(id => scopedTask(tasksRoot, id));

for (const task of tasks) {
  const { runDir, workDir } = prepareWorkdir(task.dir, scratch);
  const eventsPath = join(runDir, 'events.jsonl');
  const output = createWriteStream(eventsPath, { flags: 'wx', mode: 0o600 });
  const errors = createWriteStream(join(runDir, 'stderr.log'), { flags: 'wx', mode: 0o600 });
  const timeline = createTimeline();
  const start = performance.now();
  const child = spawn('pi', ['--no-session', '--provider', 'openai-codex', '--model',
    'gpt-6-luna', '--thinking', 'low', '--mode', 'json', '-p',
    task.prompt + '\nKeep all file changes inside the current working directory.'],
    { cwd: workDir, stdio: ['ignore', 'pipe', 'pipe'] });
  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    output.write(chunk);
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      try { timeline.record(JSON.parse(line), Math.round(performance.now() - start)); } catch { /* non-JSON */ }
    }
  });
  child.stderr.pipe(errors);
  const timer = setTimeout(() => child.kill('SIGTERM'), 150000);
  const exit = await new Promise(resolve => {
    child.on('error', () => resolve(null));
    child.on('close', resolve);
  });
  clearTimeout(timer);
  await Promise.all([new Promise(resolve => output.end(resolve)), new Promise(resolve => errors.end(resolve))]);
  const events = eventsFrom(readFileSync(eventsPath, 'utf8'));
  const baseGrade = gradeWorkdir(task, workDir);
  const shellScope = shellScopeEvidence(events, workDir);
  const grade = { pass: baseGrade.pass && shellScope.pass, checks: [...baseGrade.checks, shellScope] };
  const result = { task: task.id, exit, elapsedMs: Math.round(performance.now() - start),
    ...metrics('pi', events), grade, unfinished: timeline.unfinished(), timeline: timeline.rows };
  writeFileSync(join(runDir, 'timeline.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ task: task.id, exit, pass: exit === 0 && result.completed && grade.pass, runDir }));
  if (exit !== 0 || !result.completed) { process.exitCode = 1; break; }
  if (!grade.pass) process.exitCode = 1;
}
