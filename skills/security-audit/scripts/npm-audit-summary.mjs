import { lstatSync, readFileSync } from 'node:fs';

const maxBytes = 16 * 1024 * 1024;
const severities = ['info', 'low', 'moderate', 'high', 'critical'];
const packageName = /^(?:@[a-zA-Z0-9._~-]+\/)?[a-zA-Z0-9._~-]+$/;
const isRecord = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const validName = s => typeof s === 'string' && s.length <= 214 && packageName.test(s);
function fail() { throw new Error('Invalid or incomplete npm audit v2 report'); }
function parse(text) {
  let data;
  try { data = JSON.parse(text); } catch { fail(); }
  if (!isRecord(data) || data.error || data.auditReportVersion !== 2 ||
      !isRecord(data.vulnerabilities) || !isRecord(data.metadata?.vulnerabilities)) fail();
  const counts = Object.fromEntries(severities.map(s => [s, 0]));
  const rows = new Map();
  for (const [name, v] of Object.entries(data.vulnerabilities)) {
    if (!validName(name) || !isRecord(v) || !severities.includes(v.severity) ||
        typeof v.isDirect !== 'boolean' || !Array.isArray(v.via)) fail();
    let fix;
    if (v.fixAvailable === false) fix = 'none';
    else if (v.fixAvailable === true) fix = 'candidate';
    else if (isRecord(v.fixAvailable) && typeof v.fixAvailable.isSemVerMajor === 'boolean')
      fix = v.fixAvailable.isSemVerMajor ? 'major' : 'candidate';
    else fail();
    const via = [];
    for (const cause of v.via) {
      if (typeof cause === 'string') {
        if (!validName(cause)) fail();
        via.push(cause);
      } else if (!isRecord(cause)) fail();
    }
    counts[v.severity]++;
    rows.set(name, { severity: v.severity, direct: v.isDirect, fix, via });
  }
  for (const s of severities) if (data.metadata.vulnerabilities[s] !== counts[s]) fail();
  if (data.metadata.vulnerabilities.total !== rows.size) fail();
  return { counts, rows };
}
function file(path) {
  const meta = lstatSync(path);
  if (!meta.isFile() || meta.size > maxBytes) fail();
  const bytes = readFileSync(path);
  if (bytes.length > maxBytes) fail();
  return parse(bytes.toString('utf8'));
}
async function stdin() {
  let length = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > maxBytes) fail();
    chunks.push(chunk);
  }
  return parse(Buffer.concat(chunks).toString('utf8'));
}
const short = names => names.length ? names.slice(0, 6).map(n => n.slice(0, 52)).join(', ') + (names.length > 6 ? ` (+${names.length - 6} more)` : '') : 'none';
function summary({ counts, rows }) {
  console.log(`Total package findings: ${rows.size} | ${severities.slice().reverse().map(s => s + '=' + counts[s]).join(' ')}`);
  const direct = [...rows.values()].filter(v => v.direct).length;
  console.log(`Direct: ${direct} | transitive: ${rows.size - direct}`);
  const sorted = [...rows].sort((a,b) => severities.indexOf(b[1].severity) - severities.indexOf(a[1].severity) || a[0].localeCompare(b[0]));
  for (const [name,v] of sorted.slice(0, 8))
    console.log(`${name.slice(0, 70)} ${v.severity} ${v.direct ? 'direct' : 'transitive'} fix=${v.fix}${v.via.length ? ' via=' + short(v.via) : ''}`);
  if (sorted.length > 8) console.log(`More package rows omitted: ${sorted.length - 8}`);
  console.log('Reported fix candidates require range, dependency and runtime verification.');
}
function compare(before, after) {
  console.log('Before -> after package counts: ' + severities.slice().reverse().map(s => s + '=' + before.counts[s] + '->' + after.counts[s]).join(' '));
  const removed = [...before.rows.keys()].filter(n => !after.rows.has(n)).sort();
  const added = [...after.rows.keys()].filter(n => !before.rows.has(n)).sort();
  const changed = [...after.rows.keys()].filter(n => before.rows.has(n) && before.rows.get(n).severity !== after.rows.get(n).severity).sort();
  console.log('Removed package keys: ' + short(removed));
  console.log('Added package keys: ' + short(added));
  for (const name of changed.slice(0, 6)) console.log(`${name.slice(0, 70)}: ${before.rows.get(name).severity} -> ${after.rows.get(name).severity}`);
  if (changed.length > 6) console.log(`More severity changes omitted: ${changed.length - 6}`);
  console.log('Package-key changes, not advisory closure; compare reports from the same target and audit scope.');
}
try {
  const args = process.argv.slice(2);
  let current;
  if (args.length === 0) current = await stdin();
  else if (args.length === 2 && args[0] === '--file') current = file(args[1]);
  else if (args.length === 3 && args[0] === '--compare') {
    const before = file(args[1]); current = file(args[2]); compare(before, current);
  } else fail();
  summary(current);
  process.exitCode = current.rows.size ? 1 : 0;
} catch {
  console.error('npm-audit-summary: invalid, unreadable or incomplete v2 report. Use stdin, --file REPORT or --compare BEFORE AFTER. No audit outcome established.');
  process.exitCode = 2;
}
