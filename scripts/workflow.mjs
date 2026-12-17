import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const arity = new Map([['summary', [1, 2]], ['detail', [3, 4]], ['verify', [1]]]);
const registry = new Map([
  ['context', ['context (read)', (args) => !args.length && ['context-files.mjs']]],
  ['release', ['release summary BASE [HEAD] | detail BASE HEAD GROUP [PAGE] | verify VERSION (read)',
    ([mode, ...args]) => arity.get(mode)?.includes(args.length) && !args.some((s) => s.startsWith('-')) &&
      ['release-prep.mjs', mode, ...args]]],
  ['session', ['session current | previous (read)', (args, interactive) =>
    ((args.length === 1 && ['current', 'previous'].includes(args[0])) ||
      (!interactive && args.length === 2 && args[0] === '--file')) && ['session-cost.mjs', ...args]]],
  ['review', ['review summary | files PAGE (read; working tree only)', ([mode, page, ...rest]) =>
    !rest.length && ((mode === 'summary' && page === undefined) ||
      (mode === 'files' && /^[1-9]\d{0,5}$/.test(page ?? ''))) &&
      ['workflow-evidence.mjs', 'review', page ?? 'summary']]],
  ['audit', ['audit usage [DAYS:1–14] (read; aggregates only)', ([mode, days = '7', ...rest]) =>
    mode === 'usage' && !rest.length && /^(?:[1-9]|1[0-4])$/.test(days) && ['workflow-evidence.mjs', 'usage', days]]],
  ['check', ['check whitespace | prompts (read; failure log)', (args) => {
    if (args.length !== 1) return;
    if (args[0] === 'prompts') return ['prompt-audit.mjs'];
    if (args[0] === 'whitespace') return ['run-check.mjs', '--', 'git', 'diff', '--no-ext-diff', '--no-textconv', '--check', 'HEAD', '--'];
  }]],
]);

const clean = (value) => String(value ?? '').replace(/[\p{Cc}\p{Cf}]/gu,
  (c) => c === '\n' || c === '\t' ? c : ' ').trim();

export async function runWorkflow(argv, { cwd = process.cwd(), sessionFile, interactive = false } = {}) {
  const [name = 'help', ...args] = argv;
  if (['help', '--help', 'list'].includes(name) && !args.length) {
    const lines = [...registry.values()].map(([usage]) => '  ' + usage);
    if (!interactive) lines.push('  session --file PATH (read)');
    return { code: 0, output: ['Local workflows (no model calls):', ...lines].join('\n') };
  }
  const workflow = registry.get(name);
  const plan = workflow?.[1](args, interactive);
  if (!plan) return { code: 2, output: workflow ? 'Usage: ' + workflow[0] : 'Unknown local workflow. See help.' };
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
