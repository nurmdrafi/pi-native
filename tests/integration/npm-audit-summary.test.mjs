import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../../skills/security-audit/scripts/npm-audit-summary.mjs', import.meta.url));
const make = (vulnerabilities = {}) => {
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };
  for (const v of Object.values(vulnerabilities)) { counts[v.severity]++; counts.total++; }
  return { auditReportVersion: 2, vulnerabilities, metadata: { vulnerabilities: counts } };
};
const run = (report, args = []) => spawnSync(process.execPath, [cli, ...args], {
  input: report === undefined ? '' : JSON.stringify(report), encoding: 'utf8',
});
test('valid findings are not a passing audit; major and inherited fixes are distinguished', () => {
  const report = make({
    next: { severity: 'critical', isDirect: true, via: [{ source: 12, title: 'PRIVATE TITLE' }], fixAvailable: { name: 'next', version: '16.0.0', isSemVerMajor: true } },
    leaf: { severity: 'high', isDirect: false, via: ['next'], fixAvailable: true },
    other: { severity: 'moderate', isDirect: false, via: [], fixAvailable: false },
  });
  const r = run(report);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /Total package findings: 3/);
  assert.match(r.stdout, /next.*critical.*direct.*major/);
  assert.match(r.stdout, /leaf.*high.*transitive.*candidate.*via=next/);
  assert.match(r.stdout, /other.*moderate.*transitive.*none/);
  assert.doesNotMatch(r.stdout + r.stderr, /PRIVATE TITLE/);
});
test('zero findings passes; malformed or contradictory report cannot claim zero', () => {
  assert.equal(run(make()).status, 0);
  const bad = make(); bad.metadata.vulnerabilities.total = 1;
  assert.equal(run(bad).status, 2);
  assert.equal(run({error: {summary:'PRIVATE CREDENTIAL'}}).status, 2);
  assert.equal(run(undefined).status, 2);
  assert.doesNotMatch(run({error:{summary:'PRIVATE CREDENTIAL'}}).stderr, /PRIVATE CREDENTIAL/);
});
test('before/after comparison reports package-key changes, not claimed advisory closure', t => {
  const dir = mkdtempSync(join(tmpdir(), 'pi-audit-fixture-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const row = {severity:'high',isDirect:false,via:[],fixAvailable:false};
  const a = join(dir,'before.json'), b=join(dir,'after.json');
  writeFileSync(a, JSON.stringify(make({old:row, retained:row})));
  writeFileSync(b, JSON.stringify(make({retained:{...row,severity:'moderate'}, added:row})));
  const r = run(undefined, ['--compare',a,b]);
  assert.equal(r.status,1,r.stderr);
  assert.match(r.stdout,/Removed package keys: old/);
  assert.match(r.stdout,/Added package keys: added/);
  assert.match(r.stdout,/retained: high -> moderate/);
  assert.match(r.stdout,/not advisory closure/);
});

test('large valid report remains bounded and file mode rejects unreadable input', t => {
  const dir = mkdtempSync(join(tmpdir(), 'pi-audit-large-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const rows = Object.fromEntries(Array.from({length: 100}, (_, i) => [
    'fixture-' + i, {severity:'high',isDirect:false,via:[{title:'unused private detail '.repeat(500)}],fixAvailable:true},
  ]));
  const path = join(dir,'report.json');
  writeFileSync(path, JSON.stringify(make(rows)));
  const r = run(undefined, ['--file', path]);
  assert.equal(r.status,1,r.stderr);
  assert.match(r.stdout,/Total package findings: 100/);
  assert.match(r.stdout,/More package rows omitted: 92/);
  assert.ok(Buffer.byteLength(r.stdout) < 2000);
  assert.doesNotMatch(r.stdout,/unused private detail/);
  assert.equal(run(undefined, ['--file',join(dir,'absent.json')]).status,2);
});
