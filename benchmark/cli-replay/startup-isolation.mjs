// macOS, offline. Measure the pinned Pi host to first scripted request.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../',import.meta.url));
const host = join(root,'node_modules/.bin/pi');
const provider = join(root,'tests/tools/bench/bench-local-provider.ts');
const extensions = (...names) => names.flatMap(name=>['--extension',join(root,'extensions',name,'index.ts')]);
const native = extensions('piread','piedit','pibash');
const gate = extensions('permission-gate');
const groups = [
  ['host only',['--no-tools']],
  ['Pi built-ins',['--tools','read,edit,bash']],
  ['native tools',['--tools','piread,piedit,pibash',...native]],
  ['native + gate',['--tools','piread,piedit,pibash',...native,...gate]],
];
const n = Number(process.argv[2] ?? 15);
assert.ok(process.platform==='darwin' && Number.isInteger(n) && n>=1 && n<=30,
  'Use on macOS with 1–30 measured trials per arm and cache condition.');
const output = [];
const tmp = mkdtempSync('/tmp/pi-startup-isolation-');
const profile = `(version 1)(allow default)(deny network*)(deny file-write*)
  (allow file-write* (literal "/dev/null") (subpath "/private/tmp/${basename(tmp)}"))`;

function stats(list) {
  const sorted = [...list].sort((a,b)=>a-b);
  const mid = Math.floor(sorted.length/2);
  const decimal = value=>Number(value.toFixed(3));
  return { p50:decimal(sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2),
    p95:decimal(sorted[Math.ceil(sorted.length*.95)-1]) };
}
function run(arm, args, trial, mode) {
  const own = mkdtempSync(join(tmp,'run-'));
  const home = join(own,'home');
  const agent = join(own,'agent');
  const cache = mode==='fresh' ? join(own,'compile') : join(tmp,'reused-compile');
  for(const dir of [home,agent,cache]) mkdirSync(dir,{recursive:true});
  const file = join(own,'first-request.json');
  const env = {
    PATH:`${dirname(process.execPath)}:/usr/bin:/bin:/opt/homebrew/bin`,
    HOME:home, TMPDIR:own, PI_CODING_AGENT_DIR:agent, NODE_COMPILE_CACHE:cache,
    PI_OFFLINE:'1', PI_BENCH_FIRST_REQUEST:file,
    PGATE_CONFIG:join(root,'extensions/permission-gate/config.json'),
    PGATE_EDIT_ANCHOR_GUARD:'error', PGATE_EDIT_REGION_GUARD:'error',
  };
  const start = performance.timeOrigin + performance.now();
  const child = spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,
    host,'--no-extensions','--no-mcp','--no-skills','--no-prompt-templates','--no-context-files',
    ...args,'--extension',provider,'--provider','bench-local','--model','bench-local',
    '--mode','json','--no-session','--','Say Done.'],
  { cwd:own,env,encoding:'utf8',timeout:15000,maxBuffer:1024*1024 });
  const exitMs = performance.timeOrigin + performance.now() - start;
  assert.equal(child.status,0,`${arm} ${mode} ${trial}: ${child.error ?? child.stderr} ${child.stdout.slice(-600)}`);
  const events = child.stdout.trim().split('\n').map(x=>JSON.parse(x));
  assert.ok(events.some(e=>e.type==='agent_settled') && events.some(e=>e.type==='message_end' &&
    e.message?.role==='assistant' && e.message.content[0]?.text==='Done'), 'response not completed');
  assert.ok(!events.some(e=>e.type==='tool_execution_start'),'tools must not execute');
  const {epochMs,cpu,active,gate:gateLoaded}=JSON.parse(readFileSync(file,'utf8'));
  const expected=args[0]==='--no-tools' ? [] : args[1].split(',');
  assert.deepEqual([...active].sort(),expected.sort(),`${arm}: wrong active tools`);
  assert.equal(gateLoaded,arm==='native + gate',`${arm}: wrong gate registration`);
  const requestMs = epochMs-start;
  assert.ok(requestMs>0 && requestMs<=exitMs, 'bad time order');
  rmSync(own,{recursive:true,force:true});
  return { requestMs, exitMs, cpuMs:(cpu.user+cpu.system)/1000 };
}
try {
  for(const mode of ['fresh','reused']){
    const samples=groups.map(()=>[]);
    for(let i=-3;i<n;i++){
      for(let j=0;j<groups.length;j++){
        const index=((i+j)%groups.length+groups.length)%groups.length;
        const [arm,args]=groups[index];
        const row=run(arm,args,i,mode);
        if(i>=0)samples[index].push(row);
      }
    }
    for(let i=0;i<groups.length;i++){
      const rows=samples[i];
      output.push({arm:groups[i][0],compileCache:mode,firstRequestMs:stats(rows.map(r=>r.requestMs)),
        exitMs:stats(rows.map(r=>r.exitMs)),cpuToRequestMs:stats(rows.map(r=>r.cpuMs)),samples:rows});
    }
  }
  console.log(JSON.stringify({host:JSON.parse(readFileSync(join(root,'node_modules/@earendil-works/pi-coding-agent/package.json'),'utf8')).version,
    node:process.version,arch:process.arch,runsPerCondition:n,results:output},null,2));
} finally { rmSync(tmp,{recursive:true,force:true}); }
