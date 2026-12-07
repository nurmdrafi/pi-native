// Startup prefix: UTF-8 bytes of every prompt section and every tool schema in
// a session's first system message, the request prefix every first model call
// pays before any user text. It reads what Pi persisted for the provider
// (pi docs/session-format.md: `sections` by name, `toolsAdded`), so it measures
// the rendered prompt rather than estimating from sources as
// scripts/context-budget.mjs does. Tool bytes are Pi's persisted definitions
// (name, description, parameters, flags); the wire format differs by provider.
// Replaying later system messages yields the prompt after `/pidx on|off`.
//   --session <file.jsonl>   measure that session offline
//   --json <out>             also write the measurement there
//   --baseline <file.json>   print deltas, exit 1 when totalBytes grew
//   (default)                start Pi once in a scratch session dir with the
//                            local scripted provider and measure the live prefix
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const provider = fileURLToPath(new URL('./bench-local-provider.ts', import.meta.url));
export const local = { provider: 'bench-local', model: 'bench-local' };

export const bytes = (text) => Buffer.byteLength(text, 'utf8');
const sum = (rows) => rows.reduce((total, { bytes: size }) => total + size, 0);

export function parseSession(text) {
  if (!text.endsWith('\n')) throw new Error('Session file is empty or unfinished');
  return text.slice(0, -1).split('\n').map((line) => JSON.parse(line));
}

/** Sections keep their persisted order (the order Pi sends them); tools keep theirs. */
export function measurePrompt({ sections = {}, toolsAdded = [] }) {
  const sectionRows = Object.entries(sections).map(([name, text]) => ({ name, bytes: text == null ? 0 : bytes(text) }));
  const toolRows = toolsAdded.map((tool) => ({ name: tool.name, bytes: bytes(JSON.stringify(tool)) }));
  const sectionBytes = sum(sectionRows);
  const toolBytes = sum(toolRows);
  return { sections: sectionRows, tools: toolRows, sectionBytes, toolBytes,
    totalBytes: sectionBytes + toolBytes, estimatedTokens: Math.round((sectionBytes + toolBytes) / 4) };
}

const isSystem = ({ type, message }) => type === 'message' && message?.role === 'system';

export function startup(entries) {
  const first = entries.find(isSystem);
  if (!first) throw new Error('No system message in session');
  return measurePrompt(first.message);
}

/** Prompt and tools after replaying every system message in order: sections
 * patched by name (`null` removes), `toolsAdded` appended, `toolsRemoved`
 * dropped. This is what the model sees after `/pidx on|off` or a resume. */
export function replayPrompt(entries) {
  const sections = new Map();
  const tools = new Map();
  let messages = 0;
  for (const { message } of entries.filter(isSystem)) {
    messages += 1;
    for (const [name, text] of Object.entries(message.sections ?? {})) {
      if (text === null) sections.delete(name); else sections.set(name, text);
    }
    for (const tool of message.toolsAdded ?? []) tools.set(tool.name, tool);
    for (const tool of message.toolsRemoved ?? []) tools.delete(typeof tool === 'string' ? tool : tool.name);
  }
  if (!messages) throw new Error('No system message in session');
  return { sections: [...sections], tools: [...tools.values()], messages };
}

export function compare(measured, baseline) {
  const row = (name, was, now) => ({ name, baseline: was, now, delta: now - was });
  const at = (rows) => Object.fromEntries(rows.map(({ name, bytes: size }) => [name, size]));
  const names = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])];
  const bs = at(baseline.sections), ms = at(measured.sections), bt = at(baseline.tools), mt = at(measured.tools);
  return [
    ...names(bs, ms).map((name) => row(`section ${name}`, bs[name] ?? 0, ms[name] ?? 0)),
    ...names(bt, mt).map((name) => row(`tool ${name}`, bt[name] ?? 0, mt[name] ?? 0)),
    row('total', baseline.totalBytes, measured.totalBytes),
  ];
}

/** One offline Pi start in a scratch cwd and session dir against this repo's
 * agent dir. Only PATH, LANG and HOME pass through: the baseline must not
 * depend on the caller's PI_* environment. */
export function liveSession() {
  const root = mkdtempSync(join(tmpdir(), 'pi-startup-prefix-'));
  const sessions = join(root, 'sessions');
  mkdirSync(sessions);
  const env = { PATH: process.env.PATH, LANG: process.env.LANG, HOME: process.env.HOME };
  const result = spawnSync('pi', ['--agent-dir', repo, '--extension', provider, '--provider', local.provider, '--model', local.model,
    '--mode', 'json', '--session-dir', sessions, '--session-id', randomUUID(), '--', 'startup prefix measurement'],
  { cwd: root, env, encoding: 'utf8', timeout: 120_000 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Pi exited ${result.status ?? result.signal}: ${result.stderr}`);
  const file = readdirSync(sessions, { recursive: true }).find((name) => name.endsWith('.jsonl'));
  if (!file) throw new Error(`No session file under ${sessions}`);
  return { file: join(sessions, file), entries: parseSession(readFileSync(join(sessions, file), 'utf8')) };
}

export function parseArgs(argv) {
  let out;
  const named = {};
  for (let i = 0; i < argv.length; i += 2) {
    const match = /^--(session|json|baseline)$/.exec(argv[i]);
    if (!match || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(usage);
    if (match[1] === 'json') out = argv[i + 1]; else named[match[1]] = argv[i + 1];
  }
  return { ...named, out };
}
const usage = 'Usage: node tests/tools/bench/startup-prefix.mjs [--session <file.jsonl>] [--json <out>] [--baseline <file.json>]';

const n = (value) => value.toLocaleString('en-US');
const signed = (delta) => (delta > 0 ? '+' : '') + n(delta);

export function markdown(m) {
  return [
    ...m.sections.map(({ name, bytes: size }) => `section ${name}\t${n(size)} B`),
    ...m.tools.map(({ name, bytes: size }) => `tool ${name}\t${n(size)} B`),
    `sections ${n(m.sectionBytes)} B + tools ${n(m.toolBytes)} B = ${n(m.totalBytes)} B (~${n(m.estimatedTokens)} tokens at 4 B/token)`,
  ];
}

export function markdownCompare(rows) {
  return rows.map(({ name, baseline, now, delta }) => `${name}\t${n(baseline)} → ${n(now)} (${signed(delta)})`);
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const { session, baseline, out } = parseArgs(process.argv.slice(2));
  const m = session ? startup(parseSession(readFileSync(session, 'utf8'))) : startup(liveSession().entries);
  if (out) writeFileSync(out, `${JSON.stringify({ ...m, session: session ?? 'live' }, null, 1)}\n`, { flag: 'wx', mode: 0o600 });
  if (baseline) {
    const rows = compare(m, JSON.parse(readFileSync(baseline, 'utf8')));
    console.log(markdownCompare(rows).join('\n'));
    if (m.totalBytes > rows.at(-1).baseline) process.exit(1);
  } else {
    console.log(markdown(m).join('\n'));
  }
}
