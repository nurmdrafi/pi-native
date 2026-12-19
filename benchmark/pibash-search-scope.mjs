// Offline comparison: return only the evidence needed for discovery or locating hits.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { searchHitsFrom, hitAnchorsWindow } from '../extensions/permission-gate/rules/search-guard.ts';

const binary = process.argv[2] ? resolve(process.argv[2])
  : fileURLToPath(new URL('../bin/superbash', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'pi-search-scope-'));
const paths = Array.from({ length: 6 }, (_, i) => 'src/component-' + (i + 1) + '.js');

function search(args) {
  const result = spawnSync(binary, ['--cwd', cwd, '--timeout', '5',
    '--command', 'rg --no-config --color never --sort path ' + args],
  { encoding: 'utf8', timeout: 7000, env: { ...process.env, TMPDIR: cwd } });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const row = JSON.parse(result.stdout);
  assert.equal(row.ok, true);
  // The extension sends text as its visible preview; structured_output is separate.
  assert.equal(typeof row.text, 'string');
  return { exit: row.exit_code, text: row.text };
}

try {
  mkdirSync(join(cwd, 'src'));
  for (const path of paths) writeFileSync(join(cwd, path),
    Array.from({ length: 48 }, (_, i) => 'const MATCH_' + i + ' = "synthetic search evidence";').join('\n') + '\n');
  writeFileSync(join(cwd, 'src/unrelated.js'), 'const unrelated = 0;\n');
  const full = search('-n -F MATCH_ src');
  const compact = search('-l -F MATCH_ src');
  assert.equal(full.exit, 0);
  assert.equal(compact.exit, 0);
  const exact = spawnSync('rg', ['--no-config', '--color', 'never', '--sort', 'path', '-n', '-F', 'MATCH_', 'src'],
    { cwd, encoding: 'utf8', timeout: 5000 });
  assert.equal(exact.status, 0, exact.stderr || exact.error?.message);
  const lines = exact.stdout.trim().split('\n');
  assert.deepEqual([...new Set(lines.map(line => line.split(':')[0]))], paths);
  assert.deepEqual(compact.text.trim().split('\n'), paths);
  for (const flags of ['-n', '-l']) assert.equal(search(flags + ' -F NOT_IN_FIXTURE src').exit, 1);
  assert.ok(Buffer.byteLength(compact.text) < Buffer.byteLength(full.text));
  mkdirSync(join(cwd, 'wide'));
  const names = ['wide/one.ts', 'wide/two.ts', 'wide/three.ts'];
  const needle = '404_TRACE';
  const prefix = 'const data = "' + '界'.repeat(180) + ' ';
  for (const path of names) writeFileSync(join(cwd, path),
    [prefix + needle, '// unrelated', prefix + needle + ' ' + needle, prefix + needle, ''].join('";\n'));
  const fullLine = search('-nH -F ' + needle + ' wide');
  const matched = search('-nH -o -F ' + needle + ' wide');
  const expected = ['one', 'three', 'two'].flatMap(name =>
    [1, 3, 3, 4].map(line => 'wide/' + name + '.ts:' + line + ':' + needle));
  assert.equal(fullLine.exit, 0);
  assert.equal(matched.exit, 0);
  assert.deepEqual(matched.text.trim().split('\n'), expected, 'all matches including same-line repeats');
  const anchor = searchHitsFrom(matched.text, cwd, (path, base) => resolve(base, path), existsSync);
  const fullLineAnchor = searchHitsFrom(fullLine.text, cwd, (path, base) => resolve(base, path), existsSync);
  const locations = map => [...map.values()].reduce((total, positions) => total + positions.size, 0);
  assert.equal(locations(anchor), 9);
  assert.ok(locations(fullLineAnchor) < locations(anchor), 'full line previews lose hit locations to clipping');
  for (const path of names) {
    const absolute = resolve(cwd, path);
    assert.deepEqual([...anchor.get(absolute)], [1, 3, 4]);
    assert.ok(hitAnchorsWindow(anchor, absolute, { start: 3, end: 3 }));
    assert.equal(hitAnchorsWindow(anchor, absolute, { start: 2, end: 2 }), false);
  }
  const one = search('-nH -o -F ' + needle + ' wide/one.ts');
  assert.deepEqual(one.text.trim().split('\n'), expected.slice(0, 4), 'single-file output retains the path');
  assert.equal(search('-nH -o -F NOT_IN_FIXTURE wide').exit, 1);
  console.log(JSON.stringify({
    files: paths.length, matches: lines.length,
    fullPreviewBytes: Buffer.byteLength(full.text), fileListPreviewBytes: Buffer.byteLength(compact.text),
    sameFiles: true, missingMatchExitCode: 1,
    lineEvidence: {
      matches: expected.length, fullPreviewLocations: locations(fullLineAnchor), compactLocations: locations(anchor),
      fullPreviewBytes: Buffer.byteLength(fullLine.text), compactPreviewBytes: Buffer.byteLength(matched.text),
    },
  }));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
