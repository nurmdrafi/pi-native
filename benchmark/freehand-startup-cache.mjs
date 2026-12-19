import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
const root=realpathSync(new URL('..',import.meta.url)), tmp=realpathSync(mkdtempSync('/private/tmp/freehand-startup.'));
const pi=realpathSync(join(root,'node_modules/.bin/pi'));
const provider=join(root,'tests/tools/bench/bench-local-provider.ts');
const settings=JSON.parse(readFileSync(join(root,'settings.json'),'utf8'));
settings.packages=[];settings.cacheWarming='off';
const shared=join(tmp,'warm-cache');mkdirSync(shared);
const sandbox='(version 1)(allow default)(deny network*)(deny file-write* (require-not (require-any (literal "/dev/null") (subpath '+JSON.stringify(tmp)+'))))';
const series={fresh:[],reused:[],rpcPrewarm:[]};
const n=12;
try{
 const sample=(arm,i)=>{
  const slot=mkdtempSync(join(tmp,arm+'-')), agent=join(slot,'agent'), work=join(slot,'work');
  mkdirSync(agent);mkdirSync(work);
  for(const item of ['extensions','skills','prompts','AGENTS.md'])symlinkSync(join(root,item),join(agent,item));
  writeFileSync(join(agent,'settings.json'),JSON.stringify(settings));
  const marker=join(slot,'first.json');
  const cache=arm==='reused'?shared:slot;
  const env={HOME:slot,TMPDIR:cache,PATH:dirname(process.execPath)+':/opt/homebrew/bin:/usr/bin:/bin',
    PI_CODING_AGENT_DIR:agent, PI_OFFLINE:'1', PI_BENCH_FIRST_REQUEST:marker, JITI_FS_CACHE:'1', JITI_RESPECT_TMPDIR_ENV:'1'};
  let prewarmMs=null;
  if(arm==='rpcPrewarm'){
   const begun=performance.now();
   const p=spawnSync('/usr/bin/sandbox-exec',['-p',sandbox,process.execPath,pi,'--offline','--agent-dir',agent,'--no-session','--mode','rpc'],
    {env,cwd:work,input:'{"type":"get_commands"}\n',encoding:'utf8',timeout:12000,maxBuffer:2*1024*1024});
   prewarmMs=performance.now()-begun;
   assert.equal(p.status,0,p.stderr.slice(-2000));
   const reply=p.stdout.trim().split('\n').filter(Boolean).map(JSON.parse);
   assert(reply.some(x=>x.type==='response' && x.command==='get_commands' && x.success),'RPC command warm-up did not complete');
   assert(!reply.some(x=>x.type==='tool_execution_start'||x.type==='agent_start'));
  }
  const start=performance.timeOrigin+performance.now();
  const run=spawnSync('/usr/bin/sandbox-exec',['-p',sandbox,process.execPath,pi,'--offline','--agent-dir',agent,
    '--extension',provider,'--provider','bench-local','--model','bench-local','--mode','json','--no-session','--','Say Done.'],
    {env,cwd:work,encoding:'utf8',timeout:12000,maxBuffer:2*1024*1024});
  const wall=performance.timeOrigin+performance.now()-start;
  assert.equal(run.status,0,run.stderr.slice(-2000));
  const r=JSON.parse(readFileSync(marker,'utf8'));
  assert.deepEqual(r.active,['superbash']); assert(r.pidx&&!r.gate);
  const events=run.stdout.trim().split('\n').map(JSON.parse);
  assert(events.some(x=>x.type==='agent_settled'));
  assert(!events.some(x=>x.type==='tool_execution_start'));
  assert(readdirSync(join(cache,'jiti')).length>0,'expected populated Jiti cache');
  return {requestMs:r.epochMs-start,totalMs:wall,cpuMs:(r.cpu.user+r.cpu.system)/1000,...(prewarmMs===null?{}:{prewarmMs,totalIncludingPrewarmMs:wall+prewarmMs})};
 };
 sample('reused',-1);
 const arms=Object.keys(series);
 for(let i=0;i<n;i++)for(const arm of [...arms.slice(i%arms.length),...arms.slice(0,i%arms.length)])series[arm].push(sample(arm,i));
 const stats=a=>{const x=a.slice().sort((a,b)=>a-b);return {p50:+((x[5]+x[6])/2).toFixed(1),p95:+x[11].toFixed(1)}};
 const result=Object.fromEntries(Object.entries(series).map(([arm,rows])=>[arm,{n:rows.length,...Object.fromEntries(Object.keys(rows[0]).map(k=>[k,stats(rows.map(r=>r[k]))]))}]));
 console.log(JSON.stringify({conditions:"same installed Pi CLI and local profile; external packages omitted; fresh processes; no remote provider or tool call",result},null,2));
}finally{rmSync(tmp,{recursive:true,force:true});}
