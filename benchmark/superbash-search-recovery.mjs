// Offline correctness and visible-output accounting for paging one saved search.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import registerSuperbash, { __resetDaemonForTest } from '../extensions/superbash/index.ts';
let shell;
registerSuperbash({ on() {}, registerTool(tool) { shell = tool; } });
const bin = name => name === 'piread' && process.env.PI_READ_BIN
  ? process.env.PI_READ_BIN : fileURLToPath(new URL('../bin/' + name, import.meta.url));
const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'pi-search-recovery-')));
const env = { ...process.env, TMPDIR: cwd, PI_READ_COMPRESS: '1' };
const flags = ['--no-config', '--color', 'never', '--sort', 'path', '-nH', '-o', '-F'];
const bytes = Buffer.byteLength;
const pageSize = 20;

function run(binary, args, exitCode = 0) {
  const child = spawnSync(binary, args, { cwd, env, encoding: 'utf8', timeout: 7000 });
  assert.equal(child.status, exitCode, child.stderr || child.error?.message);
  return child.stdout;
}

async function search(needle, ...paths) {
  // All shell words below are fixed safe fixture values, not user input.
  const args = [...flags, needle, ...paths];
  const reply = await shell.execute('search', { command: 'rg ' + args.join(' ') }, undefined, undefined, { cwd });
  const result = { ok: true, text: reply.content[0].text, exit_code: reply.structuredContent.exit_code,
    fullOutputPath: reply.details?.fullOutputPath };
  assert.ok(bytes(result.text) <= 2048);
  return { args, result };
}

async function verify(target, distinct) {
  const { args, result } = await search('needle', target);
  assert.equal(result.exit_code, 0);
  const raw = run('rg', args);
  const lines = raw.trimEnd().split('\n');
  assert.equal(lines.length, distinct);
  const resolved = realpathSync(result.fullOutputPath);
  const childPath = relative(cwd, resolved);
  assert.ok(childPath && !childPath.startsWith('..') && !isAbsolute(childPath));
  assert.ok(result.text.includes('[Full output: ' + result.fullOutputPath + ']'));
  assert.equal(readFileSync(resolved, 'utf8'), raw, 'recovery receipt points to the exact saved stream');

  const pages = [];
  const visiblePages = [];
  for (let offset = 1; offset <= lines.length; offset += pageSize) {
    const row = JSON.parse(run(bin('piread'), ['--path', resolved, '--offset', String(offset), '--limit', String(pageSize)]));
    assert.equal(row.ok, true);
    assert.equal(row.truncation ?? null, null);
    assert.ok(bytes(row.content) <= 2048);
    const expectedPage = lines.slice(offset - 1, offset - 1 + pageSize);
    const [hits, continuation] = row.content.trimEnd().split('\n\n');
    assert.deepEqual(hits.split('\n'), expectedPage);
    if (offset + pageSize <= lines.length) {
      assert.match(continuation, new RegExp('Use offset=' + (offset + pageSize) + ' to continue'));
    }
    pages.push(hits);
    visiblePages.push(row.content);
  }
  assert.deepEqual(pages.flatMap(page => page.trimEnd().split('\n')), lines);
  return { fixture: target, matches: lines.length, previewBytes: bytes(result.text),
    firstPageBytes: bytes(visiblePages[0]), rawBytes: bytes(raw), pagingCalls: pages.length,
    allPageBytes: visiblePages.reduce((total, page) => total + bytes(page), 0) };
}

const previousTmp = process.env.TMPDIR;
process.env.TMPDIR = cwd;
try {
  writeFileSync(join(cwd, 'hot.ts'), '/* ' + '界'.repeat(120) + ' needle needle */\n' +
    'const needle = 1;\n'.repeat(179));
  mkdirSync(join(cwd, 'sparse'));
  for (let i = 0; i < 90; i++) {
    writeFileSync(join(cwd, 'sparse', 'component-' + String(i).padStart(3, '0') + '.ts'), '// needle\n');
  }
  const cases = [await verify('hot.ts', 181), await verify('sparse', 90)];
  // If the file is already known, broad search plus receipt paging is extra work.
  const target = 'sparse/component-089.ts';
  const intended = run('rg', [...flags, 'needle', target]).trimEnd();
  const broad = (await search('needle', 'sparse')).result;
  assert.ok(broad.fullOutputPath);
  const late = JSON.parse(run(bin('piread'), ['--path', broad.fullOutputPath, '--offset', '90', '--limit', '1']));
  const focused = (await search('needle', target)).result;
  assert.equal(late.ok, true);
  assert.equal(late.content.trimEnd().split('\n\n')[0], intended);
  assert.equal(focused.text.trimEnd(), intended);
  assert.equal(focused.fullOutputPath, undefined);
  const focusedCase = { broadThenPageBytes: bytes(broad.text) + bytes(late.content),
    focusedBytes: bytes(focused.text), broadThenPageCalls: 2, focusedCalls: 1 };
  const absent = (await search('missing-needle', 'hot.ts')).result;
  assert.equal(absent.exit_code, 1);
  assert.equal(absent.fullOutputPath, undefined);
  const partial = (await search('needle', 'hot.ts', 'absent.ts')).result;
  assert.equal(partial.exit_code, 2, 'output with hits can still be incomplete');
  console.log(JSON.stringify({ cases, focusedCase, noMatchExit: absent.exit_code, incompleteExit: partial.exit_code }, null, 2));
} finally {
  __resetDaemonForTest();
  if (previousTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = previousTmp;
  rmSync(cwd, { recursive: true, force: true });
}
