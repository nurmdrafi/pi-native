// Phase 3 acceptance for the pidx opt-in, modeled on the replay smoke: real Pi
// (the `pi` bin), real extensions from this agent dir, offline scripted
// provider. Checks the tools the model is declared, read back from the
// session's system messages (startup-prefix.mjs replayPrompt): no pidx schema
// at startup, declared after `/pidx on`, withdrawn after `/pidx off`, and the
// same after a resume. Drives `--mode rpc` directly (rpc.md: strict LF
// framing, responses by id, `agent_settled` when a run is over), so it does
// not depend on the pi package copy under node_modules.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { local, parseSession, replayPrompt, startup } from './startup-prefix.mjs';
import { isolatedAgentEnv } from './isolated-agent.mjs';

const provider = fileURLToPath(new URL('./bench-local-provider.ts', import.meta.url));

/** Minimal rpc client around one Pi process: prompts driven to `agent_settled`. */
class Rpc {
  constructor(child, timeoutMs = 15_000) {
    this.child = child;
    this.pending = new Map();
    this.count = 0;
    this.stderr = '';
    // Bound the entire session, including an unresponsive shutdown.
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    this.exit = new Promise((resolve) => {
      let spawnError;
      child.once('error', (error) => { spawnError = error; });
      child.once('close', (code, signal) => {
        clearTimeout(deadline);
        const detail = spawnError ? spawnError.message : `Pi exited ${code ?? signal}`;
        resolve({ timedOut, detail: timedOut ? `Pi RPC timed out after ${timeoutMs} ms` : detail });
      });
    });
    // Failed writes are reported by the write callback in send().
    child.stdin.on('error', () => {});
    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        this.record(JSON.parse(line.replace(/\r$/, '')));
      }
    });
    child.stderr.on('data', (chunk) => { this.stderr += chunk; });
  }

  static start(args, cwd, env) {
    return new Rpc(spawn('pi', ['--mode', 'rpc', '--provider', local.provider, '--model', local.model, ...args],
      { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] }));
  }

  record(record) {
    if (record.type === 'response') this.pending.get(record.id)?.(record);
    else if (record.type === 'agent_settled') this.settled?.resolve(record);
  }

  async wait(promise, operation) {
    return Promise.race([promise, this.exit.then(({ detail }) => {
      throw new Error(`${operation}: ${detail}${this.stderr ? `\n${this.stderr}` : ''}`);
    })]);
  }

  async send(command) {
    const id = `r${++this.count}`;
    const { promise, resolve, reject } = Promise.withResolvers();
    this.pending.set(id, resolve);
    try {
      this.child.stdin.write(`${JSON.stringify({ id, ...command })}\n`, (error) => {
        if (error) reject(new Error(`${command.type}: ${error.message}`, { cause: error }));
      });
      return await this.wait(promise, command.type);
    } finally {
      this.pending.delete(id);
    }
  }

  /** One prompt through to settlement; an extension command answers "handled" with no run. */
  async turn(message) {
    this.settled = Promise.withResolvers();
    try {
      const response = await this.send({ type: 'prompt', message });
      if (!response.success) throw new Error(`prompt failed: ${JSON.stringify(response.error)} ${this.stderr}`);
      if (response.data.disposition !== 'handled') {
        await this.wait(this.settled.promise, `agent_settled for ${JSON.stringify(message)}`);
      }
      return response.data.disposition;
    } finally {
      this.settled = undefined;
    }
  }

  async state() {
    const response = await this.send({ type: 'get_state' });
    if (!response.success) throw new Error(`get_state failed: ${this.stderr}`);
    return response.data;
  }

  async close() {
    this.child.stdin.end();
    const { timedOut, detail } = await this.exit;
    if (timedOut) throw new Error(`shutdown: ${detail}${this.stderr ? `\n${this.stderr}` : ''}`);
  }
}

test('an unresponsive Pi RPC command fails with a deadline instead of hanging', async () => {
  const child = spawn(process.execPath, ['-e', 'process.stdin.resume()'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const rpc = new Rpc(child, 200);
  await assert.rejects(rpc.send({ type: 'get_state' }), /get_state: Pi RPC timed out after 200 ms/);
  assert.equal(child.signalCode, 'SIGKILL');
});

const toolNames = (entries) => replayPrompt(entries).tools.map(({ name }) => name).sort();

test('pidx schema: absent at startup, declared by /pidx on, withdrawn by /pidx off, correct after resume', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pidx-activation-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sessions = join(root, 'sessions');
  const cwd = join(root, 'cwd');
  mkdirSync(sessions);
  mkdirSync(cwd);
  const env = isolatedAgentEnv(root);
  const args = (extra = []) => ['--extension', provider, '--session-dir', sessions, ...extra];
  const entries = (file) => parseSession(readFileSync(file, 'utf8'));
  const native = ['superbash'];

  const first = Rpc.start(args(), cwd, env);
  t.after(() => first.close());
  const commands = await first.send({ type: 'get_commands' });
  assert.ok(commands.data.commands.some(({ name }) => name === 'pidx'), '/pidx command must be registered');
  assert.equal(await first.turn('hello'), 'started');
  const file = (await first.state()).sessionFile;
  for (const name of native) assert.ok(toolNames(entries(file)).includes(name), `startup must declare ${name}`);
  assert.deepEqual(toolNames(entries(file)), native, 'startup must expose only superbash');
  assert.ok(!toolNames(entries(file)).includes('pidx'), 'startup must not declare pidx');
  assert.ok(!startup(entries(file)).tools.some(({ name }) => name === 'pidx'));

  assert.equal(await first.turn('/pidx status'), 'handled');
  assert.ok(!toolNames(entries(file)).includes('pidx'), 'status must not change the declared tools');
  assert.equal(await first.turn('/pidx on'), 'handled');
  await first.turn('hello');
  assert.ok(toolNames(entries(file)).includes('pidx'), '/pidx on must declare pidx on the next request');
  assert.equal(await first.turn('/pidx bogus'), 'handled');
  await first.turn('hello');
  assert.ok(toolNames(entries(file)).includes('pidx'), 'an unknown argument must not change the declared tools');
  await first.close();

  const second = Rpc.start(args(['--session', file]), cwd, env);
  t.after(() => second.close());
  assert.equal(await second.turn('hello'), 'started');
  assert.ok(toolNames(entries(file)).includes('pidx'), 'activation must survive a resume');
  assert.equal(await second.turn('/pidx off'), 'handled');
  await second.turn('hello');
  assert.ok(!toolNames(entries(file)).includes('pidx'), '/pidx off must withdraw pidx on the next request');
  for (const name of native) assert.ok(toolNames(entries(file)).includes(name), `/pidx off must keep ${name}`);
  await second.close();

  const third = Rpc.start(args(['--session', file]), cwd, env);
  t.after(() => third.close());
  assert.equal(await third.turn('hello'), 'started');
  assert.ok(!toolNames(entries(file)).includes('pidx'), 'withdrawal must survive a resume');
});

test('pidx activation follows the selected session within one Pi process', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pidx-session-switch-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sessions = join(root, 'sessions');
  const cwd = join(root, 'cwd');
  mkdirSync(sessions);
  mkdirSync(cwd);
  const rpc = Rpc.start(['--extension', provider, '--session-dir', sessions], cwd, isolatedAgentEnv(root));
  t.after(() => rpc.close());
  await rpc.turn('start first session');
  const first = (await rpc.state()).sessionFile;
  await rpc.turn('/pidx on');
  await rpc.turn('confirm activation');
  assert.ok(toolNames(parseSession(readFileSync(first, 'utf8'))).includes('pidx'));

  const created = await rpc.send({ type: 'new_session' });
  assert.equal(created.success, true);
  assert.equal(created.data.cancelled, false);
  await rpc.turn('start second session');
  const second = (await rpc.state()).sessionFile;
  assert.notEqual(second, first);
  assert.ok(!toolNames(parseSession(readFileSync(second, 'utf8'))).includes('pidx'), 'new sessions must start with pidx inactive');

  const switched = await rpc.send({ type: 'switch_session', sessionPath: first });
  assert.equal(switched.success, true);
  assert.equal(switched.data.cancelled, false);
  await rpc.turn('resume first session');
  assert.ok(toolNames(parseSession(readFileSync(first, 'utf8'))).includes('pidx'), 'switching back must restore pidx');
});
