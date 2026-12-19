// Live resource compatibility probe. Uses the installed Pi and existing sign-in.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { eventsFrom, metrics, snapshot, changedPaths } from './head-to-head.mjs';
import { prepareWorkdir } from './lib/workdir.mjs';
import { fileURLToPath } from 'node:url';

const [scratch, approval] = process.argv.slice(2);
if (!scratch || !isAbsolute(scratch) || approval !== '--run-approved-luna')
  throw new Error('Usage: node benchmark/resource-compat.mjs ABS_SCRATCH --run-approved-luna');
const taskDir = fileURLToPath(new URL('./tasks/bugfix/t1', import.meta.url));
const probes = [
  { name: 'prompt', prompt: '/critical-thinking Diagnose the pagination failure in src/paging.js. Read the source and tests with superbash. Do not edit files.', marker: '# Diagnose before changing' },
  { name: 'skill', prompt: '/skill:systematic-debugging Diagnose the pagination failure in src/paging.js. Read the source and tests with superbash. Do not edit files.', marker: 'Systematic Debugging' },
];
for (const probe of probes) {
  const { runDir, workDir } = prepareWorkdir(taskDir, scratch);
  const before = snapshot(workDir);
  const start = performance.now();
  const child = spawnSync('pi', ['--no-session', '--provider', 'openai-codex', '--model', 'gpt-6-luna',
    '--thinking', 'low', '--mode', 'json', '-p', probe.prompt],
    { cwd: workDir, encoding: 'utf8', timeout: 150000, maxBuffer: 32 * 1024 * 1024 });
  const events = eventsFrom(child.stdout ?? '');
  const user = events.filter(e => e.type === 'message_end' && e.message?.role === 'user');
  const expanded = user.some(e => JSON.stringify(e.message.content).includes(probe.marker));
  const calls = events.filter(e => e.type === 'tool_execution_start').map(e => e.toolName);
  const changes = changedPaths(before, snapshot(workDir));
  const result = { probe: probe.name, exit: child.status, elapsedMs: Math.round(performance.now() - start),
    ...metrics('pi', events), expanded, calls, changes,
    pass: child.status === 0 && expanded && calls.includes('superbash') && changes.length === 0 };
  writeFileSync(join(runDir, 'events.jsonl'), child.stdout ?? '', { flag: 'wx', mode: 0o600 });
  writeFileSync(join(runDir, 'resource-compat.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ ...result, runDir }));
  if (!result.pass) process.exitCode = 1;
}
