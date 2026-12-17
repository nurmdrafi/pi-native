import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CombinedAutocompleteProvider } from '@earendil-works/pi-tui';
import { commandRows, findCommands } from '../../extensions/operator-ui/commands.ts';
import { isolatedAgentEnv } from '../../tests/tools/bench/isolated-agent.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const provider = join(repo, 'tests/tools/bench/bench-local-provider.ts');
const candidate = join(repo, 'extensions/operator-ui/index.ts');

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (n) => Number(sorted[Math.ceil(sorted.length * n) - 1].toFixed(3));
  return { n: sorted.length, p50: quantile(0.5), p95: quantile(0.95) };
}

function startupComparison() {
  const scratch = mkdtempSync(join(tmpdir(), 'pi-operator-ui-'));
  try {
    const env = isolatedAgentEnv(scratch);
    const mirrored = join(env.PI_CODING_AGENT_DIR, 'extensions');
    unlinkSync(mirrored);
    mkdirSync(mirrored);
    for (const entry of readdirSync(join(repo, 'extensions'), { withFileTypes: true })) {
      if (entry.name !== 'operator-ui') symlinkSync(join(repo, 'extensions', entry.name), join(mirrored, entry.name), entry.isDirectory() ? 'dir' : 'file');
    }
    const sessions = join(scratch, 'sessions');
    mkdirSync(sessions);
    const results = { control: [], candidate: [] };
    let prompt;
    for (let i = -1; i < 20; i++) {
      for (const arm of i % 2 === 0 ? ['control', 'candidate'] : ['candidate', 'control']) {
        const id = arm + '-sample-' + (i + 1);
        const args = ['--extension', provider, '--provider', 'bench-local', '--model', 'bench-local',
          '--mode', 'json', '--session-dir', sessions, '--session-id', id];
        if (arm === 'candidate') args.push('--extension', candidate);
        const start = performance.now();
        const run = spawnSync('pi', [...args, '--', 'Say Done.'], { cwd: scratch, env, encoding: 'utf8', timeout: 15_000 });
        const ms = performance.now() - start;
        assert.equal(run.status, 0, run.stderr || run.error?.message);
        const file = readdirSync(sessions, { recursive: true }).find((name) => name.endsWith('_' + id + '.jsonl'));
        assert.ok(file, 'offline session file exists');
        const entries = readFileSync(join(sessions, file), 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line));
        const system = entries.find((entry) => entry.message?.role === 'system')?.message;
        assert.ok(system, 'system projection is recorded');
        const projection = JSON.stringify({ sections: system.sections, tools: system.toolsAdded });
        prompt ??= projection;
        assert.equal(projection, prompt, 'effective startup prompt and tool schemas are identical');
        const user = entries.filter((entry) => entry.message?.role === 'user');
        const assistant = entries.filter((entry) => entry.message?.role === 'assistant');
        assert.equal(user.length, 1, 'identical user message count');
        assert.equal(assistant.length, 1, 'one scripted model response per run');
        if (i >= 0) results[arm].push(ms);
      }
    }
    return { modelInputMatches: true, scriptedModelCallsPerRun: 1, controlMs: stats(results.control), candidateMs: stats(results.candidate) };
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}

async function lookupComparison() {
  const queries = [
    ['mobile evidence', '/browser evidence '],
    ['open checkout', '/worktree open'],
    ['review against HEAD', '/review working'],
    ['live tab ID', '/browser pages'],
    ['context', '/context'],
    ['permissions', '/permissions'],
  ];
  const available = [
    { name: 'browser', description: 'Control Chrome', source: 'extension' },
    { name: 'worktree', description: 'Manage Git worktrees', source: 'extension' },
    { name: 'context', description: 'Inspect retained tool output', source: 'extension' },
    { name: 'permissions', description: 'Show permission rules and the last block', source: 'extension' },
  ];
  const rows = commandRows(available);
  const native = new CombinedAutocompleteProvider(available, repo, null);
  let nativeHits = 0, pickerHits = 0;
  const measured = [];
  for (const [query, expected] of queries) {
    const prefix = '/' + query;
    const existing = await native.getSuggestions([prefix], 0, prefix.length, { signal: new AbortController().signal });
    if (existing?.items.some((item) => '/' + item.value === expected.trim().split(' ')[0])) nativeHits++;
    if (findCommands(rows, query).some((row) => row.draft === expected)) pickerHits++;
    for (let i = 0; i < 200; i++) {
      const began = performance.now();
      findCommands(rows, query);
      measured.push(performance.now() - began);
    }
  }
  assert.equal(pickerHits, queries.length, 'every intent finds the expected draft');
  return { selectedIntentQueries: queries.length, nativeNameMatches: nativeHits, pickerDraftMatches: pickerHits, pickerSearchMs: stats(measured) };
}

const output = { startup: startupComparison(), lookup: await lookupComparison() };
console.log(JSON.stringify(output, null, 2));
