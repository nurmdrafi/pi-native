import { createHash, randomUUID } from 'node:crypto';
import {
  accessSync, appendFileSync, closeSync, constants, lstatSync, mkdirSync, mkdtempSync,
  openSync, readFileSync, readdirSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cases, schedule, verify } from './phase1-replay-plan.mjs';
import { collectMetrics } from './phase1-replay-metrics.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const model = 'gpt-6-luna';
const provider = 'openai-codex';
const thinking = 'low';
const fixtureDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const names = ['piedit', 'piread'];
const binaries = names.map((name) => join(repo, 'bin', name));
const gate = join(repo, 'extensions/permission-gate');
const live = { model, provider };
const local = { model: 'local-smoke', provider: 'phase1-replay-local' };
const args = [
  '--no-extensions', '--no-mcp', '--no-skills', '--no-prompt-templates', '--no-context-files',
  '--tools', names.join(','), '--thinking', thinking,
  ...names.flatMap((name) => ['--extension', join(repo, 'extensions', name, 'index.ts')]),
  '--extension', join(gate, 'index.ts'), '--extension', fileURLToPath(new URL('./phase1-replay-scope.ts', import.meta.url)),
  '--system-prompt', 'Solve the user task in the current fixture workspace. Use piread for file inspection and piedit for exact edits. Do not access anything outside the workspace.',
];

export function strictJsonLines(text) {
  if (!text.endsWith('\n')) throw new Error('JSONL artifact is empty or unfinished');
  return text.slice(0, -1).split('\n').map((line) => JSON.parse(line));
}

export function replayEnv(base, trial, fixture) {
  const env = {
    ...base, PI_REPLAY_FIXTURE: fixture, PI_READ_BIN: binaries[1], PI_EDIT_BIN: binaries[0],
    PGATE_CONFIG: join(gate, 'config.json'), PGATE_EDIT_ANCHOR_GUARD: 'error',
    PGATE_EDIT_REGION_GUARD: 'error', PI_CACHE_RETENTION: 'short',
  };
  delete env.PI_READ_BROAD_TRIAL;
  delete env.PI_READ_LINE_CAP;
  if (trial) env.PI_READ_BROAD_TRIAL = '1';
  return env;
}

function invoke(options, cwd, env, dir, name, input, target = live) {
  const stdout = join(dir, `${name}.jsonl`);
  const stderr = join(dir, `${name}.stderr`);
  const out = openSync(stdout, 'wx', 0o600);
  try {
    const err = openSync(stderr, 'wx', 0o600);
    try {
      const result = spawnSync('pi', [...args, '--provider', target.provider, '--model', target.model, ...options], {
        cwd, env, input, stdio: [input == null ? 'ignore' : 'pipe', out, err],
        timeout: input == null ? 300_000 : 30_000, killSignal: 'SIGKILL',
      });
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error(`Pi exited ${result.status ?? result.signal}; see ${stderr}`);
    } finally { closeSync(err); }
  } finally { closeSync(out); }
  const scope = readFileSync(stderr, 'utf8').split('\n').filter((line) => line.startsWith('phase1-replay-scope '));
  if (scope.length !== 1) throw new Error(`Missing or ambiguous replay scope marker; see ${stderr}`);
  const { ready, active, model: selected } = JSON.parse(scope[0].slice('phase1-replay-scope '.length));
  if (!ready || JSON.stringify(active) !== JSON.stringify(names) || selected !== target.model) {
    throw new Error(`Unexpected Pi model or tools; see ${stderr}`);
  }
  return strictJsonLines(readFileSync(stdout, 'utf8'));
}

function snapshot(workspace) {
  return Object.fromEntries(readdirSync(workspace, { withFileTypes: true }).map((entry) => {
    const path = join(workspace, entry.name);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error('Unexpected workspace entry');
    return [entry.name, fixtureDecoder.decode(readFileSync(path))];
  }));
}

function inFixture(workspace, scenario, run) {
  const [[name, text]] = Object.entries(scenario.files);
  if (readdirSync(workspace).length) throw new Error('Replay workspace is not empty');
  const path = join(workspace, name);
  writeFileSync(path, text, { flag: 'wx', mode: 0o600 });
  try { return run(name); } finally { unlinkSync(path); }
}

export function preflight(root, workspace, { armEnv = replayEnv, flag = 'PI_READ_BROAD_TRIAL', scenario = cases[0] } = {}) {
  const probes = [0, 1].map((trial) => inFixture(workspace, scenario, (fixture) => {
    const env = armEnv(process.env, trial, fixture);
    const events = invoke(['--mode', 'rpc', '--no-session'], workspace, env, root, `probe-${trial}`,
      '{"id":"replay-probe","type":"get_state"}\n');
    const state = events.find(({ id }) => id === 'replay-probe');
    if (!state?.success || state.data?.model?.id !== model || state.data.model.provider !== provider ||
      state.data.thinkingLevel !== thinking || state.data.isStreaming) throw new Error('Replay RPC probe failed');
    return env;
  }));
  const keys = new Set(probes.flatMap(Object.keys));
  const changed = [...keys].filter((key) => probes[0][key] !== probes[1][key]);
  if (JSON.stringify(changed) !== JSON.stringify([flag])) throw new Error('Probe environments differ outside the trial flag');
}

// Shared with later phases: hooks replace the arm flag, metrics collector and
// scripted provider; the defaults are the Phase 1 protocol.
export function task(root, workspace, scenario, pick, index, target = live, {
  armEnv = replayEnv, collect = collectMetrics, smoke = fileURLToPath(new URL('./phase1-replay-smoke.ts', import.meta.url)),
} = {}) {
  const dir = join(root, `task-${index + 1}`);
  const sessionDir = join(dir, 'sessions');
  mkdirSync(dir);
  mkdirSync(sessionDir);
  const sessionId = randomUUID();
  return inFixture(workspace, scenario, (fixture) => {
    const noNetwork = target !== live;
    const base = noNetwork ? { PATH: process.env.PATH, LANG: process.env.LANG, HOME: root } : process.env;
    const env = armEnv(base, pick.trial, fixture);
    const extra = noNetwork ? [
      '--agent-dir', join(root, 'local-agent'),
      '--extension', smoke,
    ] : [];
    const stages = [];
    let session;
    for (const [i, prompt] of scenario.prompts.entries()) {
      const selector = session ? ['--session', session] : ['--session-id', sessionId];
      const events = invoke([...extra, '--mode', 'json', '--session-dir', sessionDir, ...selector, '--', prompt],
        workspace, env, dir, `stage-${i + 1}`, undefined, target);
      if (!events.some(({ type }) => type === 'agent_settled')) throw new Error('Pi did not settle');
      const candidates = readdirSync(sessionDir, { recursive: true }).filter((name) => name.endsWith('.jsonl'));
      if (candidates.length !== 1) throw new Error('Expected one persisted session per task');
      const actual = join(sessionDir, candidates[0]);
      if (session && session !== actual) throw new Error('Resume did not use the same session');
      session = actual;
      const entries = strictJsonLines(readFileSync(session, 'utf8'));
      if (entries[0]?.id !== sessionId || entries[0]?.cwd !== workspace) throw new Error('Session header mismatch');
      const metrics = collect(entries);
      const files = snapshot(workspace);
      const failures = verify(scenario, { reply: metrics.final, files }, i + 1 === scenario.prompts.length ? 'final' : 'checkpoint');
      const passed = failures.length === 0 && metrics.errors.length === 0 && metrics.usage.calls > 0 &&
        metrics.final !== undefined && metrics.prompts === i + 1 &&
        metrics.models.length === 1 && metrics.models[0] === `${target.provider}/${target.model}`;
      stages.push({ passed, failures, metrics, files });
      if (!passed) break;
    }
    const cost = spawnSync(process.execPath, [join(repo, 'scripts/session-cost.mjs'), '--file', session], { encoding: 'utf8' });
    if (cost.status !== 0) throw new Error('session-cost.mjs failed');
    writeFileSync(join(dir, 'session-cost.txt'), cost.stdout, { flag: 'wx' });
    return { passed: stages.length === scenario.prompts.length && stages.every(({ passed }) => passed), stages };
  });
}

function main(argv) {
  if (argv.length !== 1 || !['--preflight', '--smoke', '--run'].includes(argv[0])) {
    throw new Error('Usage: node tests/tools/bench/phase1-replay.mjs --preflight | --smoke | --run');
  }
  if (process.env.PI_SUBAGENT_NAME) throw new Error('Run replay from the primary session');
  for (const binary of binaries) accessSync(binary, constants.X_OK);
  const workspaceRoot = mkdtempSync(join(tmpdir(), 'pi-phase1-replay-'));
  const workspace = join(workspaceRoot, 'workspace');
  mkdirSync(workspace);
  console.log(`Replay artifacts: ${workspaceRoot}`);
  if (argv[0] === '--smoke') {
    const scenario = cases.find(({ id }) => id === 'resume-edit');
    for (const trial of [0, 1]) {
      const outcome = task(workspaceRoot, workspace, scenario, { trial }, trial, local);
      writeFileSync(join(workspaceRoot, `smoke-${trial}.json`), JSON.stringify(outcome), { flag: 'wx' });
      const tools = outcome.stages.at(-1)?.metrics.results ?? [];
      const blocked = tools.filter(({ tool, error }) => tool === 'piedit' && error);
      const remedy = tools.some(({ tool, error, args }) => tool === 'piread' && !error && args.offset === 86 && args.limit === 1);
      if (!outcome.passed || tools[0]?.broadMetadata !== Boolean(trial) || blocked.length !== trial ||
        (trial && (!blocked[0].reason.startsWith('Anchor Guard (Unread):') || !remedy))) {
        throw new Error(`Offline resume smoke failed for trial=${trial}`);
      }
    }
    console.log('Offline resume smoke passed for both arms');
    return;
  }
  preflight(workspaceRoot, workspace);
  console.log(`Startup preflight passed: ${provider}/${model}, both arms, no model calls`);
  if (argv[0] !== '--run') return;
  const log = join(workspaceRoot, 'runs.ndjson');
  const record = (entry) => appendFileSync(log, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
  const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
  record({ type: 'setup', model, provider, thinking, binaries: binaries.map((path) => ({ path, sha256: sha256(path) })), cap: schedule.length });
  for (const [index, pick] of schedule.entries()) {
    record({ type: 'started', index, ...pick });
    try {
      const result = task(workspaceRoot, workspace, cases.find(({ id }) => id === pick.id), pick, index);
      record({ type: 'finished', index, ...result });
      console.log(`${index + 1}/${schedule.length} ${pick.pair} trial=${pick.trial}: ${result.passed ? 'pass' : 'fail'}`);
    } catch (error) {
      record({ type: 'error', index, error: error.message });
      throw error; // Stop on infrastructure failure; do not silently rerun.
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
