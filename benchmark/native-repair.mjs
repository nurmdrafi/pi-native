// One native Pi invocation. Configuration and the verifier stay outside the solver workspace.
import { spawnSync } from 'node:child_process';
import { openSync, closeSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, relative, isAbsolute, join } from 'node:path';
import { evaluateRepair } from './lib/repair-gate.mjs';
import { lunaUsage } from './lib/luna-accounting.mjs';
import { piTraceStats } from './lib/pi-trace-stats.mjs';

const [mode, configPath] = process.argv.slice(2);
if (mode !== '--execute-once' || !configPath) throw Error('Expected --execute-once <sealed-config.json>');
const c = JSON.parse(readFileSync(configPath, 'utf8'));
if (c.offlineVerified !== true || c.requirePatch !== true || !Array.isArray(c.command) || !Array.isArray(c.verifier))
  throw Error('A verified repair configuration is required');
const work = resolve(c.workdir), output = resolve(c.outputDir);
const rel = relative(work, output);
if (!rel || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('../')))
  throw Error('Evidence must be outside the solver workspace');
mkdirSync(output, { recursive: true, mode: 0o700 });
// Exclusive marker prevents another invocation even if startup or grading fails.
const marker = openSync(join(output, 'attempt.lock'), 'wx', 0o600); closeSync(marker);
const start = performance.now();
const run = spawnSync(c.command[0], c.command.slice(1), {
  cwd: work, env: { ...process.env, ...c.env }, stdio: ['ignore', 'pipe', 'pipe'],
  encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: c.timeoutMs ?? 240000,
});
const elapsedMs = Math.round(performance.now() - start);
// Pi's Node runtime can abort under macOS sandbox when stdout is a denied file.
// Keep its descriptors as pipes and write the receipts from the evaluator.
writeFileSync(join(output, 'pi.jsonl'), run.stdout ?? '', { flag: 'wx', mode: 0o600 });
writeFileSync(join(output, 'pi.stderr'), run.stderr ?? '', { flag: 'wx', mode: 0o600 });
const events = readFileSync(join(output, 'pi.jsonl'), 'utf8').split('\n').filter(Boolean).flatMap(line => {
  try { return [JSON.parse(line)]; } catch { return []; }
});
const source = p => c.sourcePrefixes.some(prefix => p.startsWith(prefix)) && p.endsWith('.py');
const grade = evaluateRepair({ workdir: work, baseCommit: c.baseCommit, cliStatus: run.status,
  requirePatch: true, isSource: source, verify(patch) {
    const v = spawnSync(c.verifier[0], c.verifier.slice(1), { input: patch, encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024, timeout: c.verifierTimeoutMs ?? 240000 });
    writeFileSync(join(output, 'verifier.stdout'), v.stdout ?? '', { mode: 0o600 });
    writeFileSync(join(output, 'verifier.stderr'), v.stderr ?? '', { mode: 0o600 });
    let receipt = null; try { receipt = JSON.parse(v.stdout); } catch { /* invalid receipt fails */ }
    return { pass: v.status === 0 && receipt?.pass === true, status: v.status, receipt };
  } });
writeFileSync(join(output, 'source.patch'), grade.patch, { mode: 0o600 });
const usage = lunaUsage('pi-wrapper', events);
const summary = { elapsedMs, cliStatus: run.status, signal: run.signal, startupError: run.error?.code ?? null,
  assistantMessageObserved: events.some(e => e.type === 'message_end' && e.message?.role === 'assistant'),
  usage, uncachedInput: usage ? usage.input - usage.read - usage.write : null,
  toolCalls: events.filter(e => e.type === 'tool_execution_start').length,
  trace: piTraceStats(events, elapsedMs), pass: grade.pass, checks: grade.checks,
  paths: grade.paths, originalVerifier: grade.originalVerifier };
writeFileSync(join(output, 'summary.json'), JSON.stringify(summary, null, 2), { mode: 0o600 });
console.log(JSON.stringify(summary));
process.exitCode = grade.pass ? 0 : 1;
