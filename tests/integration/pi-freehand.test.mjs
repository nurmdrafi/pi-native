import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const launcher = fileURLToPath(new URL('../../scripts/pi-freehand.mjs', import.meta.url));
function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'pi-freehand-test-'));
  t.after(() => rmSync(home, {force:true, recursive:true}));
  const work = join(home, 'fixture');
  mkdirSync(work);
  writeFileSync(join(work,'AGENTS.md'),'PROJECT_CONTEXT_SENTINEL');
  mkdirSync(join(home,'.pi'));
  symlinkSync(join(home,'.pi'),join(home,'alias'));
  writeFileSync(join(home,'docker'), '#!/bin/sh\nprintf "%s\\n" "$@"\n', {mode:0o700});
  const env = {...process.env, HOME:home, PATH:home+':'+process.env.PATH, OPENAI_API_KEY:''};
  const run = (args=[], path=work, key='') => spawnSync(process.execPath,[launcher,'fixture:local',path,...args],{cwd:work,encoding:'utf8',env:{...env,OPENAI_API_KEY:key}});
  return {run,home};
}
test('offline launches one shell tool with isolated disposable state',t=>{
  const {run}=fixture(t), r=run();
  assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/--network\nnone/);
  assert.match(r.stdout,/--tools\nbash/);
  for (const flag of ['--pull=never','--cap-drop=ALL','--security-opt=no-new-privileges','--no-context-files','--no-extensions','--no-skills','--no-mcp','--no-approve','--no-session']) assert.ok(r.stdout.split('\n').includes(flag),flag);
  const lines = r.stdout.split('\n');
  const prompt = lines[lines.indexOf('--system-prompt') + 1];
  assert.equal(prompt,readFileSync(new URL('../../context/freehand.md',import.meta.url),'utf8').trim());
  assert.doesNotMatch(r.stdout,/PROJECT_CONTEXT_SENTINEL/);
  assert.ok(prompt.split(/\s+/).length <= 65);
  assert.doesNotMatch(prompt, /must|always|never|step [0-9]/i);
  assert.equal(r.stdout.split('\n').filter(x=>x==='--mount').length,1);
  assert.doesNotMatch(r.stdout,/OPENAI_API_KEY/);
});
test('rejects broad mounts, symlink aliases, arbitrary flags, and unapproved-by-launcher online configuration',t=>{
  const {run,home}=fixture(t);
  for (const r of [run([],home),run([],join(home,'alias')),run(['--privileged']),run(['--json']),run(['--','task']),run(['--online-openai','--model','test'])]) {
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
  }
});
test('explicit online mode names but never embeds API key and protects prompt boundaries',t=>{
  const {run}=fixture(t);
  const r=run(['--online-openai','--model','test','--json','--','--extension surprise'],undefined,'FAKE_TEST_ONLY');
  assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/--network\nbridge/);
  assert.match(r.stdout,/--env\nOPENAI_API_KEY/);
  assert.match(r.stdout,/--mode\njson/);
  assert.match(r.stdout,/--print\n--\n--extension surprise/);
  assert.doesNotMatch(r.stdout,/FAKE_TEST_ONLY/);
});
