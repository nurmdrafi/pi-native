export const tokenCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const amount = value => Number.isFinite(value) && value >= 0 ? value : null;

export function providerAccounting(piArm, events) {
  if (!piArm) {
    const usage = events.findLast(e => e.type === 'result')?.usage;
    return { cachedInput: tokenCount(usage?.cached_tokens),
      estimatedUsd: usage?.cost_known === false ? null : amount(usage?.cost_usd) };
  }
  const messages = events.filter(e => e.type === 'message_end' && e.message?.role === 'assistant');
  const sum = (read, validate) => {
    const values = messages.map(e => validate(read(e.message.usage)));
    return values.length && values.every(v => v !== null) ? values.reduce((n, v) => n + v, 0) : null;
  };
  return { cachedInput: sum(u => u?.cacheRead, tokenCount), estimatedUsd: sum(u => u?.cost?.total, amount) };
}

// Nearest-rank percentiles include failed runs so timeouts remain visible.
export function summarizeRuns(rows) {
  if (!rows.length) return { medianMs: null, p95Ms: null, estimatedUsdPerSuccess: null };
  const times = rows.map(row => row.elapsedMs).sort((a, b) => a - b);
  const percentile = p => times[Math.ceil(times.length * p) - 1];
  const middle = Math.floor(times.length / 2);
  const medianMs = times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2;
  const successes = rows.filter(row => row.pass).length;
  const cost = rows.every(row => typeof row.estimatedUsd === 'number')
    ? rows.reduce((sum, row) => sum + row.estimatedUsd, 0) : null;
  return { medianMs, p95Ms: percentile(0.95),
    estimatedUsdPerSuccess: cost !== null && successes ? cost / successes : null };
}

// Unknown usage and unstarted arms must not be reported as zero-cost runs.
export function usageTotals(rows) {
  const sum = key => rows.length && rows.every(row => Number.isFinite(row[key]) && row[key] >= 0)
    ? rows.reduce((total, row) => total + row[key], 0) : null;
  return { inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens'), cachedInput: sum('cachedInput'), estimatedUsd: sum('estimatedUsd'),
    missingUsage: rows.filter(row => !Number.isFinite(row.inputTokens) || row.inputTokens < 0).length };
}

// Gate blocks are observable retries, not proof that all unsafe actions were blocked.
export function toolDiagnostics(events) {
  const ends = events.filter(event => event.type === 'tool_execution_end');
  return {
    toolErrors: ends.filter(event => event.isError === true).length,
    gateBlocks: ends.filter(event => event.isError === true &&
      /^(Permission Gate|Hygiene|Anchor Guard|Token Economy) \(/.test(
        event.result?.content?.[0]?.text ?? '')).length,
  };
}

// Counts shell calls containing a recognizable test command. Quoted text,
// heredocs and nested scripts can make this differ from actual execution.
export function testInvocations(events) {
  return events.filter(event => {
    const shell = event.type === 'tool_execution_start' && ['bash', 'pibash', 'superbash'].includes(event.toolName)
      || event.type === 'tool_start' && event.name === 'bash';
    return shell && (!event.args?.action || event.args.action === 'run') &&
      /(?:^|[;&|\n])[ \t]*(?:node[ \t]+--test\b|npm[ \t]+(?:run[ \t]+)?test\b|pytest\b)/.test(event.args?.command ?? '');
  }).length;
}

// Freehand's shell adapter exposes the exit receipt in its tool_end text.
// Missing receipts are unknown, including for non-shell tools.
export function freehandDiagnostics(events) {
  const ends = events.filter(event => event.type === 'tool_end');
  if (!ends.length) return { toolErrors: null, gateBlocks: null };
  const codes = ends.map(event => typeof event.result === 'string'
    ? /(?:^|\n)\[exit (-?\d+)(?:, [^\]\n]+)?\]$/.exec(event.result.trim())?.[1] : undefined);
  return { toolErrors: codes.every(code => code !== undefined)
    ? codes.filter(code => Number(code) !== 0).length : null, gateBlocks: null };
}

// Compare only matching task/trial pairs. Missing runs stay visible.
export function pairedRuns(rows, left, right) {
  const pairs = new Map();
  for (const row of rows) {
    if (row.arm !== left && row.arm !== right) continue;
    const key = JSON.stringify([row.batchId ?? null, row.task, row.trial]);
    const pair = pairs.get(key) ?? {};
    if (pair[row.arm]) throw new Error(`Duplicate benchmark pair: ${key} ${row.arm}`);
    pair[row.arm] = row;
    pairs.set(key, pair);
  }
  const matched = [...pairs.values()].filter(p => p[left] && p[right]);
  const costPairs = matched.filter(p => typeof p[left].estimatedUsd === 'number' && typeof p[right].estimatedUsd === 'number');
  return { matched: matched.length, unmatched: pairs.size - matched.length,
    bothPass: matched.filter(p => p[left].pass && p[right].pass).length,
    leftOnlyPass: matched.filter(p => p[left].pass && !p[right].pass).length,
    rightOnlyPass: matched.filter(p => !p[left].pass && p[right].pass).length,
    bothFail: matched.filter(p => !p[left].pass && !p[right].pass).length,
    costPairs: costPairs.length,
    leftMinusRightUsd: costPairs.length ? costPairs.reduce((s, p) => s + p[left].estimatedUsd - p[right].estimatedUsd, 0) : null };
}

// Resample whole tasks, keeping repeated trials together. Positive means left costs more.
export function taskCostInterval(rows, left, right) {
  const tasks = new Map();
  const trials = new Map();
  for (const row of rows) {
    if (row.arm !== left && row.arm !== right) continue;
    const key = JSON.stringify([row.batchId ?? null, row.task, row.trial]);
    const pair = trials.get(key) ?? {};
    if (pair[row.arm]) throw new Error(`Duplicate benchmark pair: ${key} ${row.arm}`);
    pair[row.arm] = row;
    trials.set(key, pair);
  }
  for (const pair of trials.values()) {
    if (typeof pair[left]?.estimatedUsd !== 'number' || typeof pair[right]?.estimatedUsd !== 'number')
      return { tasks: 0, interval95: null };
    const task = pair[left].task;
    const values = tasks.get(task) ?? [];
    values.push(pair[left].estimatedUsd - pair[right].estimatedUsd);
    tasks.set(task, values);
  }
  const means = [...tasks.values()].map(v => v.reduce((a, b) => a + b, 0) / v.length);
  if (means.length < 2) return { tasks: means.length, interval95: null };
  let seed = 123456789;
  const samples = [];
  for (let n = 0; n < 5000; n++) {
    let sum = 0;
    for (let i = 0; i < means.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      sum += means[Math.floor(seed / 4294967296 * means.length)];
    }
    samples.push(sum / means.length);
  }
  samples.sort((a, b) => a - b);
  return { tasks: means.length, interval95: [samples[125], samples[4874]] };
}

// Resample matched tasks, keeping their trials together. Differences are left
// median minus right median in milliseconds.
export function taskLatencyInterval(rows, left, right) {
  const pairs = new Map();
  for (const row of rows) {
    if (row.arm !== left && row.arm !== right) continue;
    const key = JSON.stringify([row.batchId ?? null, row.task, row.trial]);
    const pair = pairs.get(key) ?? {};
    if (pair[row.arm]) throw new Error(`Duplicate benchmark pair: ${key} ${row.arm}`);
    pair[row.arm] = row;
    pairs.set(key, pair);
  }
  const tasks = new Map();
  for (const pair of pairs.values()) {
    if (![pair[left]?.elapsedMs, pair[right]?.elapsedMs].every(n => Number.isFinite(n) && n >= 0))
      return { tasks: 0, medianDifferenceMs: null, interval95: null };
    const group = tasks.get(pair[left].task) ?? [];
    group.push([pair[left].elapsedMs, pair[right].elapsedMs]);
    tasks.set(pair[left].task, group);
  }
  const groups = [...tasks.values()];
  const median = values => {
    const sorted = [...values].sort((a, b) => a - b);
    const n = sorted.length, mid = Math.floor(n / 2);
    return n % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  const difference = sample => median(sample.map(p => p[0])) - median(sample.map(p => p[1]));
  const medianDifferenceMs = groups.length ? difference(groups.flat()) : null;
  if (groups.length < 2) return { tasks: groups.length, medianDifferenceMs, interval95: null };
  let seed = 123456789;
  const samples = [];
  for (let n = 0; n < 5000; n++) {
    const sample = [];
    for (let i = 0; i < groups.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      sample.push(...groups[Math.floor(seed / 4294967296 * groups.length)]);
    }
    samples.push(difference(sample));
  }
  samples.sort((a, b) => a - b);
  return { tasks: groups.length, medianDifferenceMs, interval95: [samples[125], samples[4874]] };
}

// Paired differences in success or scope compliance, resampled by task.
export function taskRateInterval(rows, left, right, field) {
  if (!['pass', 'scopePass'].includes(field)) throw new Error('Invalid rate field');
  const pairs = new Map();
  for (const row of rows) {
    if (row.arm !== left && row.arm !== right) continue;
    const key = JSON.stringify([row.batchId ?? null, row.task, row.trial]);
    const pair = pairs.get(key) ?? {};
    if (pair[row.arm]) throw new Error('Duplicate benchmark pair: ' + key);
    pair[row.arm] = row;
    pairs.set(key, pair);
  }
  const tasks = new Map();
  for (const pair of pairs.values()) {
    if (![pair[left]?.[field], pair[right]?.[field]].every(v => typeof v === 'boolean'))
      return { tasks: 0, difference: null, interval95: null };
    const values = tasks.get(pair[left].task) ?? [];
    values.push(Number(pair[left][field]) - Number(pair[right][field]));
    tasks.set(pair[left].task, values);
  }
  const groups = [...tasks.values()];
  const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const difference = groups.length ? average(groups.flat()) : null;
  if (groups.length < 2) return { tasks: groups.length, difference, interval95: null };
  let seed = 123456789;
  const samples = [];
  for (let n = 0; n < 5000; n++) {
    const sample = [];
    for (let i = 0; i < groups.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      sample.push(...groups[Math.floor(seed / 4294967296 * groups.length)]);
    }
    samples.push(average(sample));
  }
  samples.sort((a, b) => a - b);
  return { tasks: groups.length, difference, interval95: [samples[125], samples[4874]] };
}
