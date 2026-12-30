import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const USAGE = 'Usage: node scripts/session-cost.mjs current [--totals] | previous | --file <session.jsonl>';
const SESSION_NAME = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z_.+\.jsonl$/;
const LIMIT = 5;

async function* entries(path) {
  const stream = createReadStream(path, { encoding: 'utf8' });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  let line = 0;
  try {
    for await (const text of lines) {
      line++;
      if (!text.trim()) continue;
      try {
        yield [line, JSON.parse(text)];
      } catch {
        throw new Error(`Invalid session JSON at line ${line} of ${basename(path)}`);
      }
    }
  } finally {
    lines.close();
    stream.destroy();
  }
}

function validateHeader(header, path) {
  if (header?.type !== 'session' || typeof header.id !== 'string' || typeof header.cwd !== 'string') {
    throw new Error(`Missing session header in ${basename(path)}`);
  }
  return header;
}

async function readHeader(path) {
  for await (const [, header] of entries(path)) return validateHeader(header, path);
  return validateHeader(undefined, path);
}

async function pickSession(args) {
  if (args[0] === '--file' && args.length === 2) return resolve(args[1]);
  if (args.length !== 1 || !['current', 'previous'].includes(args[0])) throw new Error(USAGE);
  const active = process.env.PI_SESSION_FILE;
  if (!active) throw new Error('PI_SESSION_FILE is missing; use --file with the intended session log');
  const current = resolve(active);
  if (args[0] === 'current') return current;

  const { cwd } = await readHeader(current);
  const name = basename(current);
  if (!SESSION_NAME.test(name)) throw new Error('Cannot infer the predecessor of a nonstandard session filename; use --file');
  const directory = dirname(current);
  const candidates = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && SESSION_NAME.test(entry.name) && entry.name.slice(0, 24) < name.slice(0, 24))
    .map((entry) => entry.name).sort().reverse();
  for (const candidate of candidates) {
    const path = join(directory, candidate);
    if ((await readHeader(path)).cwd === cwd) return path;
  }
  throw new Error('No earlier session for this project in the active session directory; use --file');
}

function tally(line) {
  return { line, calls: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, peak: 0, cost: 0 };
}

function addUsage(totals, usage) {
  for (const key of ['input', 'cacheRead', 'cacheWrite', 'output']) totals[key] += usage[key] ?? 0;
  totals.peak = Math.max(totals.peak, (usage.input ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0));
  totals.cost += usage.cost?.total ?? 0;
  totals.calls++;
}

function keepTop(list, entry, compare) {
  list.push(entry);
  list.sort(compare);
  if (list.length > LIMIT) list.pop();
}

function summarize({ calls, input, cacheRead, cacheWrite, output, peak, cost }) {
  return `${calls} model calls, ${input} fresh, ${cacheRead} cached read, ${cacheWrite} cache write, ${output} output; peak input context ${peak}; $${cost.toFixed(4)} logged`;
}

function firstSeen(seen, id) {
  if (typeof id !== 'string' || !id) return true;
  if (seen.has(id)) return false;
  seen.add(id);
  return true;
}

function tallyDuration(tally, duration) {
  tally.entries++;
  if (typeof duration === 'number' && Number.isFinite(duration) && duration >= 0) {
    tally.timed++;
    tally.ms += duration;
  }
}

function durationSummary(label, { entries, timed, ms }) {
  return `${label} duration: ${timed ? (ms / 1000).toFixed(2) + 's' : 'unmeasured'} (${timed}/${entries} timed)`;
}

async function report(path, totalsOnly = false) {
  let header;
  const totals = tally(0);
  let request = tally(0);
  const costly = [];
  const replies = [];
  const responsesSeen = new Set();
  const toolResultsSeen = new Set();
  const modelDuration = { entries: 0, timed: 0, ms: 0 };
  const toolDuration = { entries: 0, timed: 0, ms: 0 };
  let toolTurns = 0;
  let singleTurns = 0;
  const closeRequest = () => {
    if (request.calls) keepTop(costly, request, (a, b) => b.cost - a.cost || b.peak - a.peak);
  };
  for await (const [line, entry] of entries(path)) {
    if (!header) {
      header = validateHeader(entry, path);
      continue;
    }
    if (entry.type !== 'message') continue;
    const { role, usage, content, toolName, customType, responseId, toolCallId, durationMs } = entry.message;
    if (role === 'assistant' && !firstSeen(responsesSeen, responseId)) continue;
    if (!totalsOnly && role === 'toolResult' && !firstSeen(toolResultsSeen, toolCallId)) continue;
    if (totalsOnly) {
      if (role === 'assistant' && usage) addUsage(totals, usage);
      continue;
    }
    if (role === 'assistant') {
      tallyDuration(modelDuration, durationMs);
      const calls = Array.isArray(content) ? content.filter(block => block.type === 'toolCall').length : 0;
      if (calls) toolTurns++;
      if (calls === 1) singleTurns++;
    } else if (role === 'toolResult') {
      tallyDuration(toolDuration, durationMs);
    }
    // Goal continuations trigger a new model run without a visible user message.
    if (role === 'user' || (role === 'custom' && customType === 'freehand-goal-continuation')) {
      closeRequest();
      request = tally(line);
    } else if (role === 'assistant' && usage) {
      addUsage(request, usage);
      addUsage(totals, usage);
    } else if (role === 'toolResult' && Array.isArray(content)) {
      let bytes = 0;
      let images = 0;
      for (const block of content) {
        if (block.type === 'text') bytes += Buffer.byteLength(block.text);
        if (block.type === 'image') images++;
      }
      if (bytes || images) keepTop(replies, { line, toolName, bytes, images }, (a, b) => b.images - a.images || b.bytes - a.bytes);
    }
  }
  validateHeader(header, path);
  if (totalsOnly) return console.log('Total: ' + summarize(totals));
  closeRequest();
  console.log(`Session ${header.id} (${basename(path)})`);
  console.log(`Total: ${summarize(totals)}`);
  console.log(durationSummary('Model', modelDuration));
  console.log(durationSummary('Tool', toolDuration));
  if (toolTurns) console.log(`Single-call turns: ${singleTurns}/${toolTurns} (${Math.round(singleTurns / toolTurns * 100)}%)`);
  else console.log('Single-call turns: none recorded');
  console.log('Durations are summed logged events, not task wall time; parallel work can overlap.');
  if (costly.length) console.log('Highest-cost requests (session log line):');
  for (const group of costly) console.log(`  line ${group.line || 'before first user message'}: ${summarize(group)}`);
  if (replies.length) console.log('Largest tool replies (images first; sizes are not token counts):');
  for (const { line, toolName, bytes, images } of replies) console.log(`  line ${line} ${toolName}: ${bytes} text bytes, ${images} image(s)`);
}

try {
  const args = process.argv.slice(2);
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) console.log(USAGE);
  else if (args.length === 2 && args[0] === 'current' && args[1] === '--totals') {
    await report(await pickSession(['current']), true);
  } else await report(await pickSession(args));
} catch (error) {
  console.error(`session-cost: ${error.message}`);
  process.exitCode = 1;
}
