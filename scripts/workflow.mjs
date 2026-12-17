import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { workflowRegistry } from "./workflows/registry.mjs";

const exec = promisify(execFile);

const clean = (value) => String(value ?? '').replace(/[\p{Cc}\p{Cf}]/gu,
  (c) => c === '\n' || c === '\t' ? c : ' ').trim();

export function agentWorkflowGroups() {
  return [...workflowRegistry].filter(([, entry]) => entry.agent).map(([group]) => group);
}

export function isAgentWorkflow(group, args) {
  if (group === 'catalog') return args.length === 0 || args.length === 1 && workflowRegistry.get(args[0])?.agent === true;
  const entry = workflowRegistry.get(group);
  return entry?.agent === true && Boolean(entry.plan(args, false));
}

export async function runWorkflow(argv, { cwd = process.cwd(), sessionFile, interactive = false } = {}) {
  const agent = !interactive && argv[0] === '--agent';
  const [name = 'help', ...args] = agent ? argv.slice(1) : argv;
  const entries = [...workflowRegistry.values()].filter((entry) => !agent || entry.agent);
  if (name === 'coverage') {
    if (agent) return { code: 2, output: 'Coverage requires direct operator invocation.' };
    if (args.length > 1) return { code: 2, output: 'Usage: coverage [group]' };
    const { workflowCoverage } = await import('./workflows/coverage.mjs');
    try { return workflowCoverage(workflowRegistry, args[0]); }
    catch { return { code: 1, output: 'Could not read the workflow coverage inventory.' }; }
  }
  if (name === 'catalog') {
    if (args.length > 1) return { code: 2, output: 'Usage: catalog [group]' };
    const names = args.length ? args : [...workflowRegistry.keys()];
    const cards = names.map((key) => workflowRegistry.get(key)).filter((entry) => entries.includes(entry));
    if (!cards.length) return { code: 2, output: 'No matching recipe in this catalog.' };
    return { code: 0, output: cards.map((entry) => entry.usage + ': ' + entry.purpose).join('\n') };
  }
  if (['help', '--help', 'list'].includes(name) && !args.length) {
    const lines = entries.map((entry) => '  ' + entry.usage + ' (' + entry.access + ')');
    if (!agent) lines.push('  coverage [group] (instruction link inventory)');
    if (!interactive && !agent) lines.push('  session --file PATH (read)');
    return { code: 0, output: ['Local workflows (no model calls):', ...lines].join('\n') };
  }
  const workflow = workflowRegistry.get(name);
  if (agent && workflow && !workflow.agent) return { code: 2, output: 'This workflow requires direct operator invocation.' };
  const plan = workflow?.plan(args, interactive);
  if (!plan) return { code: 2, output: workflow ? 'Usage: ' + workflow.usage : 'Unknown local workflow. See help.' };
  const [script, ...scriptArgs] = plan;
  const env = { ...process.env, PI_OFFLINE: '1', PI_SKIP_VERSION_CHECK: '1',
    GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' };
  if (interactive) env.PI_SESSION_FILE = sessionFile ?? '';
  try {
    const { stdout, stderr } = await exec(process.execPath, [
      fileURLToPath(new URL(script, import.meta.url)), ...scriptArgs,
    ], { cwd, env, encoding: 'utf8', timeout: 20_000, maxBuffer: 16 * 1024 });
    return { code: 0, output: clean(stdout || stderr) || 'PASS' };
  } catch (error) {
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' || error.killed) {
      return { code: 1, output: 'Local workflow exceeded its output or time limit. Narrow the request.' };
    }
    return { code: typeof error.code === 'number' ? error.code : 1,
      output: clean(error.stderr || error.stdout) || 'Local workflow failed before producing a result.' };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runWorkflow(process.argv.slice(2));
  (result.code ? console.error : console.log)(result.output);
  process.exitCode = result.code;
}
