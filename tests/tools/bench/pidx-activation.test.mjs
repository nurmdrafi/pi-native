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

const provider = fileURLToPath(new URL('./bench-local-provider.ts', import.meta.url));
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const env = { PATH: process.env.PATH, LANG: process.env.LANG, HOME: process.env.HOME };

/** Minimal rpc client around one Pi process: prompts driven to `agent_settled`. */
class Rpc {
  constructor(child) {
    this.child = child;
    this.pending = new Map();
    this.settled = [];
    this.count = 0;
    this.stderr = '';
    this.exit = new Promise((resolve) => child.once('exit', (code, signal) => {
      for (const { reject } of this.pending.values()) reject(new Error(`Pi exited ${code ?? signal}: ${this.stderr}`));
      resolve();
    }));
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

  static start(args, cwd) {
    return new Rpc(spawn('pi', ['--mode', 'rpc', '--provider', local.provider, '--model', local.model, ...args],
      { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] }));
  }

  record(record) {
    if (record.type === 'response') this.pending.get(record.id)?.resolve(record);
    else if (record.type === 'agent_settled') for (const resolve of this.settled.splice(0)) resolve(record);
  }

  send(command) {
    return new Promise((resolve, reject) => {
      const id = `r${++this.count}`;
      this.pending.set(id, { resolve, reject });
      this.child.stdin.write(`${JSON.stringify({ id, ...command })}\n`);
    });
  }

  /** One prompt through to settlement; an extension command answers "handled" with no run. */
  async turn(message) {
    const settled = new Promise((resolve) => this.settled.push(resolve));
    const response = await this.send({ type: 'prompt', message });
    if (!response.success) throw new Error(`prompt failed: ${JSON.stringify(response.error)} ${this.stderr}`);
    if (response.data.disposition !== 'handled') await settled;
    return response.data.disposition;
  }

  async state() {
    const response = await this.send({ type: 'get_state' });
    if (!response.success) throw new Error(`get_state failed: ${this.stderr}`);
    return response.data;
  }

  async close() { this.child.stdin.end(); await this.exit; }
}

const toolNames = (entries) => replayPrompt(entries).tools.map(({ name }) => name).sort();

test('pidx schema: absent at startup, declared by /pidx on, withdrawn by /pidx off, correct after resume', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pidx-activation-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sessions = join(root, 'sessions');
  const cwd = join(root, 'cwd');
  mkdirSync(sessions);
  mkdirSync(cwd);
  const args = (extra = []) => ['--agent-dir', repo, '--extension', provider, '--session-dir', sessions, ...extra];
  const entries = (file) => parseSession(readFileSync(file, 'utf8'));
  const native = ['pibash', 'piedit', 'piread', 'piwrite'];

  const first = Rpc.start(args(), cwd);
  t.after(() => first.close());
  const commands = await first.send({ type: 'get_commands' });
  assert.ok(commands.data.commands.some(({ name }) => name === 'pidx'), '/pidx command must be registered');
  assert.equal(await first.turn('hello'), 'started');
  const file = (await first.state()).sessionFile;
  for (const name of native) assert.ok(toolNames(entries(file)).includes(name), `startup must declare ${name}`);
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

  const second = Rpc.start(args(['--session', file]), cwd);
  t.after(() => second.close());
  assert.equal(await second.turn('hello'), 'started');
  assert.ok(toolNames(entries(file)).includes('pidx'), 'activation must survive a resume');
  assert.equal(await second.turn('/pidx off'), 'handled');
  await second.turn('hello');
  assert.ok(!toolNames(entries(file)).includes('pidx'), '/pidx off must withdraw pidx on the next request');
  for (const name of native) assert.ok(toolNames(entries(file)).includes(name), `/pidx off must keep ${name}`);
  await second.close();

  const third = Rpc.start(args(['--session', file]), cwd);
  t.after(() => third.close());
  assert.equal(await third.turn('hello'), 'started');
  assert.ok(!toolNames(entries(file)).includes('pidx'), 'withdrawal must survive a resume');
});
