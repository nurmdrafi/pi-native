#!/usr/bin/env node
// Measure the rendered Pi startup prefix with a global skill on and off.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedAgentEnv } from '../tests/tools/bench/isolated-agent.mjs';
import { parseSession, startup } from '../tests/tools/bench/startup-prefix.mjs';

const skillPath = process.argv[2];
const trials = Number(process.argv[3] ?? 3);
if (!skillPath || !Number.isInteger(trials) || trials < 1 || trials > 10)
  throw new Error('Usage: node benchmark/global-skill-context-ab.mjs SKILL.md [trials 1..10]');
const source = readFileSync(resolve(skillPath), 'utf8');
const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
assert.ok(frontmatter && /^disable-model-invocation: true\r?$/m.test(frontmatter[1]),
  'Skill must have disable-model-invocation: true in frontmatter');
const name = frontmatter[1].match(/^name: ([a-z0-9]+(?:-[a-z0-9]+)*)\r?$/m)?.[1];
assert.ok(name, 'Skill must have a valid name');
const enabled = source.replace(/^disable-model-invocation: true\r?\n/m, '');
const root = mkdtempSync(join(tmpdir(), 'pi-global-skill-ab-'));
const env = isolatedAgentEnv(root);
const skill = join(root, '.agents', 'skills', name, 'SKILL.md');
mkdirSync(dirname(skill), { recursive: true });
const provider = fileURLToPath(new URL('../tests/tools/bench/bench-local-provider.ts', import.meta.url));
const sessions = join(root, 'sessions');
mkdirSync(sessions);
const variants = ['enabled', 'disabled', 'enabled-reader', 'disabled-reader'];
const results = Object.fromEntries(variants.map(name => [name, []]));
for (let trial = 0; trial < trials; trial++) {
  for (const variant of (trial % 2 ? [...variants].reverse() : variants)) {
    const isEnabled = variant.startsWith('enabled');
    const reader = variant.endsWith('-reader');
    writeFileSync(skill, isEnabled ? enabled : source);
    const id = randomUUID();
    const start = performance.now();
    const run = spawnSync('pi', [...(reader ? ['--tools', 'read,superbash'] : []), '--extension', provider, '--provider', 'bench-local', '--model', 'bench-local',
      '--mode', 'json', '--session-dir', sessions, '--session-id', id, '--', 'startup prefix measurement'],
    { cwd: root, env, encoding: 'utf8', timeout: 120000 });
    if (run.status !== 0) throw new Error(run.stderr || run.error?.message || 'Pi startup failed');
    const elapsedMs = performance.now() - start;
    const session = readdirSync(sessions, { recursive: true }).find(name => name.includes(id) && name.endsWith('.jsonl'));
    assert.ok(session, 'session receipt exists');
    const entries = parseSession(readFileSync(join(sessions, session), 'utf8'));
    const first = entries.find(e => e.type === 'message' && e.message?.role === 'system').message;
    const skillSections = Object.entries(first.sections ?? {}).filter(([, value]) => typeof value === 'string' && value.includes(name));
    assert.equal(skillSections.length > 0, isEnabled && reader,
      'Default profile hides skill prompts when read and bash are disabled');
    const prefix = startup(entries);
    results[variant].push({ totalBytes: prefix.totalBytes, estimatedTokens: prefix.estimatedTokens,
      skillSectionBytes: skillSections.reduce((n, [, value]) => n + Buffer.byteLength(value), 0),
      wallMs: Math.round(elapsedMs) });
  }
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const summary = Object.fromEntries(Object.entries(results).map(([name, rows]) => [name,
  Object.fromEntries(Object.keys(rows[0]).map(key => [key, median(rows.map(row => row[key]))]))]));
console.log(JSON.stringify({ trials, summary, results, note: 'Offline scripted provider. Prefix bytes and Pi estimates are not billed tokens. Scratch sessions retained.' }, null, 2));
