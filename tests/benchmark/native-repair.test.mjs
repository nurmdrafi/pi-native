import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('native runner grades a scripted source change once and refuses a second attempt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'native-repair-test-'));
  const work = join(dir, 'work'); mkdirSync(work); mkdirSync(join(work, 'src'));
  writeFileSync(join(work, 'src/a.py'), 'value = 0\n');
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: work, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr); return r.stdout.trim();
  };
  git('init', '-q'); git('add', '.'); git('-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '-qm', 'base');
  const fakePi = "require('node:fs').writeFileSync('src/a.py','value = 1\\n'); console.log(JSON.stringify({type:'message_end',message:{role:'assistant',usage:{input:1,cacheRead:2,cacheWrite:0,output:1}}}))";
  const verifier = "let s='';process.stdin.on('data',x=>s+=x);process.stdin.on('end',()=>console.log(JSON.stringify({pass:s.includes('value = 1')})))";
  const config = join(dir, 'config.json'), out = join(dir, 'output');
  writeFileSync(config, JSON.stringify({ offlineVerified: true, requirePatch: true, workdir: work, outputDir: out,
    baseCommit: git('rev-parse', 'HEAD'), sourcePrefixes: ['src/'],
    command: [process.execPath, '-e', fakePi], verifier: [process.execPath, '-e', verifier] }));
  const run = () => spawnSync(process.execPath, [resolve('benchmark/native-repair.mjs'), '--execute-once', config], { encoding: 'utf8' });
  assert.equal(run().status, 0);
  const summary = JSON.parse(readFileSync(join(out, 'summary.json')));
  assert.equal(summary.pass, true); assert.equal(summary.uncachedInput, 1);
  assert.notEqual(run().status, 0);
});
