import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync,mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { basename,dirname,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { replayTasks } from './fixtures.mjs';

const [task='bugfix/t1']=process.argv.slice(2);
assert.ok(process.platform==='darwin'&&Object.hasOwn(replayTasks,task),
  'Usage on macOS: node benchmark/cli-replay/pi-native.mjs [bugfix/t1|bugfix/t2|bugfix/t3]');
const root=fileURLToPath(new URL('../..',import.meta.url));
const d=mkdtempSync('/tmp/pi-native-cli-replay-');
try{
  const home=join(d,'home'), agent=join(d,'agent'), runs=join(d,'runs');
  for(const dir of [home,agent,runs])mkdirSync(dir);
  const env={
    PI_CLI_REPLAY_REPORT:join(d,'tool-text.json'),
    HOME:home,TMPDIR:d,PATH:`${dirname(process.execPath)}:/usr/bin:/bin:/opt/homebrew/bin`,
    PI_CODING_AGENT_DIR:agent,PI_OFFLINE:'1',PI_CLI_REPLAY_TASK:task,
    PGATE_CONFIG:join(root,'extensions/permission-gate/config.json'),
    PGATE_EDIT_ANCHOR_GUARD:'error',PGATE_EDIT_REGION_GUARD:'error',
  };
  function bench(...args){
    const r=spawnSync(process.execPath,[join(root,'benchmark/bench.mjs'),...args,'--runs-root',runs],{env,encoding:'utf8'});
    assert.equal(r.status,0,r.stdout+'\n'+r.stderr);
    return r.stdout;
  }
  const started=bench('start','--task',task,'--arm','pi-native-scripted');
  const id=/^runId: (.+)$/m.exec(started)?.[1];
  assert.ok(id);
  const work=join(runs,id,'work');
  const prompt=started.split('--- task prompt (paste into the agent session) ---\n')[1].split('\n\n--- arm config')[0];
  const ext=name=>['--extension',join(root,'extensions',name,'index.ts')];
  const profile=`(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (literal "/dev/null") (subpath "/private/tmp/${basename(d)}"))`;
  const launched=performance.timeOrigin+performance.now();
  const r=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,
    join(root,'node_modules/.bin/pi'),'--no-extensions','--no-mcp','--no-skills','--no-prompt-templates','--no-context-files',
    '--tools','piread,piedit,superbash',...ext('piread'),...ext('piedit'),...ext('superbash'),...ext('permission-gate'),
    '--extension',fileURLToPath(new URL('./pi-provider.ts',import.meta.url)),
    '--provider','fixture-tool-replay','--model','fixture-tool-replay','--mode','json','--no-session','--',prompt,
  ],{cwd:work,env,encoding:'utf8',timeout:15000,maxBuffer:2*1024*1024});
  const processMs=performance.timeOrigin+performance.now()-launched;
  assert.equal(r.status,0,r.stderr+'\n'+r.stdout?.slice(-2400));
  const events=r.stdout.trim().split('\n').map(line=>JSON.parse(line));
  const calls=events.filter(e=>e.type==='tool_execution_end');
  assert.deepEqual(calls.map(e=>e.toolName),['piread','piedit','superbash'],r.stderr+'\n'+r.stdout.slice(-5000));
  assert.ok(calls.every(e=>!e.isError),JSON.stringify(calls));
  assert.ok(events.some(e=>e.type==='agent_settled'),'Pi did not settle');
  const {arrivals,toolText}=JSON.parse(readFileSync(env.PI_CLI_REPLAY_REPORT,'utf8'));
  const milestonesMs=arrivals.map(at=>at-launched);
  assert.deepEqual(toolText.map(row=>row.tool),calls.map(row=>row.toolName));
  console.log(JSON.stringify({tools:calls.map(e=>e.toolName),toolText,processMs,milestonesMs,grade:JSON.parse(bench('grade','--run',id)),model:'scripted, no inference'}));
}finally{rmSync(d,{recursive:true,force:true});}
