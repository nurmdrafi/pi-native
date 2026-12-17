import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const binary = process.argv[2] ?? fileURLToPath(new URL('../bin/piread', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'pi-workflow-read-'));
const size = (replies) => replies.reduce((total, reply) => total + Buffer.byteLength(reply.content), 0);
const matches = (replies, expected) =>
  expected.every((line) => replies.some(({ content }) => content.includes(line)));
function read(path, ...args) {
  const reply = JSON.parse(execFileSync(binary, ['--path', path, ...args], { cwd, encoding: 'utf8', timeout: 5000 }));
  assert.equal(reply.ok, true);
  return reply;
}

try {
  const rows = Array.from({ length: 140 }, (_, i) =>
    'export const generatedRule' + String(i + 1).padStart(3, '0') + ' = "fixture rule";');
  const small = rows.slice(0, 65);
  const large = Array.from({ length: 1700 }, (_, i) => 'fixture-entry-' + String(i + 1).padStart(4, '0') + ' ' + 'x'.repeat(60));
  writeFileSync(join(cwd, 'rules.txt'), rows.join('\n') + '\n');
  writeFileSync(join(cwd, 'small.txt'), small.join('\n') + '\n');
  writeFileSync(join(cwd, 'large.txt'), large.join('\n') + '\n');
  const known = rows[49];
  const distant = large[1499];
  const narrow = {
    full: [read('rules.txt')], hits: [read('rules.txt', '--hits', 'generatedRule050')],
    window: [read('rules.txt', '--offset', '50', '--limit', '5')],
  };
  for (const [mode, replies] of Object.entries(narrow)) {
    assert.ok(matches(replies, [known]), mode);
    console.log('known file and symbol / ' + mode + ': ' + size(replies) + ' bytes, ' + replies.length + ' read');
  }
  const smallFull = [read('small.txt')];
  const smallHits = [read('small.txt', '--hits', 'generatedRule010')];
  assert.ok(matches(smallFull, small));
  assert.ok(!matches(smallHits, small), 'a hit preview must not stand in for all lines');
  console.log('complete small file / full: ' + size(smallFull) + ' bytes, 1 read');
  console.log('complete small file / hits then full: ' + size([...smallHits, ...smallFull]) + ' bytes, 2 reads');
  const wide = [read('large.txt')];
  assert.ok(wide[0].truncation, 'fixture must exceed the default budget');
  assert.ok(!matches(wide, [distant]), 'fixture must leave late evidence out of the first page');
  const bounded = [read('large.txt', '--offset', '1500', '--limit', '5')];
  assert.ok(matches(bounded, [distant]));
  console.log('late evidence / broad first page then window: ' + size([...wide, ...bounded]) + ' bytes, 2 reads');
  console.log('late evidence / known window: ' + size(bounded) + ' bytes, 1 read');
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
