import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { findElements, parseFind } from '../../extensions/chrome-devtools-mcp/find-elements.mjs';
const file = fileURLToPath(import.meta.url);
const run = input => findElements(input.snapshot, input.criteria);
if (process.argv[2] === '--noop') process.exit(0);
if (process.argv[2] === '--bench') {
  const text = readFileSync(0, 'utf8'), value = JSON.parse(text), n = Number(process.argv[3]);
  let sink = 0;
  for (let i=0; i<20; i++) sink += run(value).text.length;
  let start = process.hrtime.bigint();
  for (let i=0; i<n; i++) sink += run(value).text.length;
  const lookup_ns = Number(process.hrtime.bigint()-start);
  start = process.hrtime.bigint();
  for (let i=0; i<n; i++) sink += run(JSON.parse(text)).text.length;
  console.log(JSON.stringify({ lookup_ns, parse_lookup_ns:Number(process.hrtime.bigint()-start), iterations:n, sink }));
  process.exit(0);
}
const binary = process.argv[2];
if (!binary) throw Error('Pass the offline-built release executable');
function exec(command,args,input) { const r=spawnSync(command,args,{input,encoding:'utf8',maxBuffer:64*1024*1024}); if(r.status!==0) throw Error(r.stderr || `exit ${r.status}`); return r.stdout; }
const fixture = count => ({role:'RootWebArea',children:Array.from({length:count},(_,i)=>({id:`2_${i+1}`,role:i%9===0?'button':'textbox',name:i%17===0?'Save changes':`Fixture row ${i} বাংলা`,value:'synthetic hidden value',disabled:i%34===0,required:i%3===0}))});
// Structured tree mimics the checked-in region fixture, plus synthetic probes.
const precise = {role:'RootWebArea', children:[{id:'2_3',role:'form',name:'Edit account', children:[{id:'2_4',role:'heading',name:'Profile'},{id:'2_5',role:'textbox',name:'Name',value:'private fixture value',required:true},{id:'2_6',role:'button',name:'Save "draft" \\ now',disabled:true,selected:true},{id:'2_7',role:'button',name:'বাংলা '.repeat(40)},{id:'2_8',role:'button',name:'Save\uFEFFchanges'},{id:'2_9',role:'button',name:'Save\u0085changes'}, {id:'2_10',role:'button',name:'a\u202Eb'}, {id:'bad',role:'button',name:'Save changes'},null]}]};
const caseOf=(snapshot,text,role,exact=false)=>({snapshot,criteria:parseFind({text,role,exact})});
const cases=[caseOf(precise,'Name','textbox',true),caseOf(precise,'Save "draft"'),caseOf(precise,'বাংলা'),caseOf(precise,'Save changes','button',true),caseOf(precise,'Save\u0085changes','button',true),caseOf(precise,'a\u202Eb'),caseOf(precise,'missing'),caseOf(fixture(400),'save changes','button'),caseOf(fixture(4000),'save changes'),caseOf(fixture(25000),'save changes'),caseOf({children:[{id:'2_1',role:'invalid role',name:'x',checked:true},{id:'2_2',role:'BUTTON',name:'X'}]},'x'),caseOf(fixture(10),'missing')];
const rust=JSON.parse(exec(binary,['--cases'],JSON.stringify(cases)));
assert.deepEqual(rust,cases.map(run),'exact JS oracle parity');
const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const results=[];
for(const count of [400,4000]) {
  const input=JSON.stringify(caseOf(fixture(count),'save changes'));
  const iterations=count===400?300:100, js=[], native=[];
  for(let i=0;i<7;i++) {
    const a=()=>js.push(JSON.parse(exec(process.execPath,[file,'--bench',String(iterations)],input)));
    const b=()=>native.push(JSON.parse(exec(binary,['--bench',String(iterations)],input)));
    if(i%2===0){a();b();}else{b();a();}
  }
  const summary=r=>({lookup_us:median(r.map(x=>x.lookup_ns/iterations/1000)),parse_lookup_us:median(r.map(x=>x.parse_lookup_ns/iterations/1000))});
  results.push({nodes:count+1,input_bytes:Buffer.byteLength(input),rounds:7,iterations_per_round:iterations,js:summary(js),rust:summary(native)});
}
const start={js:[],rust:[]};
for(let i=0;i<11;i++){
  const one=(key,cmd,args)=>{const t=performance.now();exec(cmd,args);start[key].push(performance.now()-t);};
  if(i%2===0){one('js',process.execPath,[file,'--noop']);one('rust',binary,['--noop']);}else{one('rust',binary,['--noop']);one('js',process.execPath,[file,'--noop']);}
}
console.log(JSON.stringify({parity:`${cases.length}/${cases.length}`,results,startup_median_ms:{js:median(start.js),rust:median(start.rust)},scope:'structured unscoped valid criteria only; synthetic fixtures; no CDP/Chrome or runtime'},null,2));
