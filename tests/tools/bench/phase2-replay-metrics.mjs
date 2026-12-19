// Phase 2 metrics on top of the Phase 1 collection: the whole-result budget
// view (per-result budget, overrun, late notices), follow-up classification
// that does not depend on Phase 1 metadata, and gate blocks by cause.
import { collectMetrics as collectBase, projectedText } from './phase1-replay-metrics.mjs';
import {
  BASH_CAP_BYTES, BASH_CAP_LINES, BASH_READ_CAPBYTES, BASH_READ_CAPLINES,
  READ_BROAD_BYTES, READ_BROAD_LINES,
} from '../../../extensions/permission-gate/bounds.gen.ts';

export function budgetFor({ tool, broadMetadata }) {
  if (tool === 'bash' || tool === 'pibash' || tool === 'superbash') return { bytes: BASH_CAP_BYTES, lines: BASH_CAP_LINES };
  if (tool !== 'piread' && tool !== 'read') return undefined;
  return broadMetadata ? { bytes: READ_BROAD_BYTES, lines: READ_BROAD_LINES }
    : { bytes: BASH_READ_CAPBYTES, lines: BASH_READ_CAPLINES };
}

// Late gate notices: every producer the final admission pass may drop.
const NOTICE = /^(?:Token Economy \(Re-read\):|Phase \([^)]*\):|Cadence:)/;
const cause = (reason) => /^([A-Za-z][^:]*):/.exec(reason)?.[1] ?? 'other';
const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
const requestedRange = (args, total) => {
  const offset = args.offset ?? 1;
  return range(offset, Math.min(args.limit > 0 ? offset + args.limit - 1 : Infinity, total));
};

/** Source lines a successful native read showed. Trial-arm results carry the
 * gate's certified `finalRead` windows; otherwise derive spans from native
 * metadata (identical in both arms) or from `NN:` hits rows. */
export function shownLines(args, details, text, total) {
  if (details.finalRead) {
    return details.finalRead.windows.flatMap(([a, b]) => range(a, Math.min(b, total)));
  }
  if (typeof args.hits === 'string') {
    return [...text.matchAll(/^(\d+):/gm)].map(([, n]) => Number(n));
  }
  const omitted = (details.compaction?.omissions ?? []).map(({ startLine, endLine }) => [startLine, endLine]);
  return requestedRange(args, total).filter((n) => !omitted.some(([a, b]) => n >= a && n <= b));
}

/** A read is a continuation when it starts at the first line of that path not
 * shown yet, a re-read when at least half of the lines it shows were already
 * shown (the gate's R1x ratio), otherwise other. Nothing shown (for example a
 * clipped result) is other. */
export function classifyFollowUp(state, path, args, shown, total) {
  const seen = state.get(path) ?? { lines: new Set() };
  state.set(path, seen);
  if (!seen.lines.size) { for (const n of shown) seen.lines.add(n); return 'first'; }
  const overlap = shown.filter((n) => seen.lines.has(n)).length;
  let next = 1;
  while (seen.lines.has(next)) next++;
  const followUp = !shown.length ? 'other'
    : typeof args.hits !== 'string' && (args.offset ?? 1) === next ? 'continuation'
      : overlap / shown.length >= 0.5 ? 're-read' : 'other';
  for (const n of shown) seen.lines.add(n);
  return followUp;
}

/** `lineCounts`: fixture name → total lines, from the plan's scenario. */
export function collectMetrics(entries, { lineCounts = {} } = {}) {
  const metrics = collectBase(entries);
  const results = entries.filter((entry) => entry.type === 'message' && entry.message.role === 'toolResult').map((entry) => entry.message);
  if (results.length !== metrics.results.length) throw new Error('Result messages misaligned with metrics');
  const state = new Map();
  metrics.budget = { results: 0, overruns: 0, overrunBytes: 0, notices: 0, byTool: {} };
  metrics.followUps = { first: 0, continuation: 0, 're-read': 0, other: 0 };
  metrics.blocks = {};
  for (const [i, item] of metrics.results.entries()) {
    const { content, details = {} } = results[i];
    const text = projectedText(content);
    if (item.tool === 'piread') item.certified = Object.hasOwn(details, 'finalRead');
    item.notices = text.split('\n').filter((line) => NOTICE.test(line)).map((line) => line.slice(0, line.indexOf(':')));
    metrics.budget.notices += item.notices.length;
    if (item.tool === 'piedit' && item.error) {
      const key = cause(item.reason);
      metrics.blocks[key] = (metrics.blocks[key] ?? 0) + 1;
    }
    const budget = budgetFor(item);
    if (!budget) continue;
    metrics.budget.results++;
    item.budget = budget;
    const bytes = Math.max(0, item.bytes - budget.bytes);
    const lines = Math.max(0, item.lines - budget.lines);
    item.overrun = bytes || lines ? { bytes, lines } : null;
    if (item.overrun) { metrics.budget.overruns++; metrics.budget.overrunBytes += bytes; }
    const byTool = metrics.budget.byTool[item.tool] ??= { results: 0, bytes: 0, overruns: 0 };
    byTool.results++;
    byTool.bytes += item.bytes;
    byTool.overruns += item.overrun ? 1 : 0;
    if (item.tool !== 'piread' || item.error) continue;
    const total = lineCounts[String(item.args.path).split('/').at(-1)];
    if (!Number.isInteger(total)) continue;
    item.shown = shownLines(item.args, details, text, total);
    item.followUp = classifyFollowUp(state, item.args.path, item.args, item.shown, total);
    metrics.followUps[item.followUp]++;
  }
  return metrics;
}
