import assert from 'node:assert/strict';
import test from 'node:test';
import { createJobView } from '../../extensions/superbash/job-view.ts';
function harness(mode='tui') {
 const jobs=new Map(), handlers=new Map();let component, renders=0;
 const ui={setWidget(_key,factory){component=factory?.({terminal:{rows:42},requestRender(){renders++;}},{fg(_color,text){return text;}});},notify(){}};
 const pi={on(n,fn){handlers.set(n,fn);},registerCommand(){throw Error("Job view must not register slash commands");}};
 const view=createJobView(pi,jobs);handlers.get('session_start')({}, {mode,ui});
 return {jobs,view,get component(){return component;},get renders(){return renders;},ctx:{mode,ui},close(){handlers.get('session_shutdown')();}};
}
const job=command=>({command,startedAt:performance.now()-1000,state:'running',controller:new AbortController()});
const mouse=(overrides={})=>({type:'click',button:'left',x:1,y:1,shift:false,alt:false,ctrl:false,...overrides});
test('one live view per job retains identity, streams new output and preserves replies', async()=>{
 const h=harness();try {
  const a=job("node <<'JS'\nconsole.log('submitted version')\nJS"),b=job('sleep 10');h.jobs.set('aaaaaaaa',a);h.jobs.set('bbbbbbbb',b);h.view.changed();
  assert.match(h.component.render(60).join('\n'),/No output yet/);
  a.latest={content:[{type:'text',text:'Error: first actionable\nstack boilerplate\nnew progress'}]};const raw=structuredClone(a.latest);h.view.changed();
  for(const width of [60,120]){const s=h.component.render(width).join('\n');assert.match(s,/aaaaaaaa/);assert.match(s,/bbbbbbbb/);assert.match(s,/first actionable/);assert.match(s,/new progress/);}
  assert.deepEqual(a.latest,raw);
  assert.equal(h.component.handleMouse(mouse({type:'drag'})),undefined);
  assert.equal(h.component.handleMouse(mouse({type:'wheel'})),undefined);
  assert.equal(h.component.handleMouse(mouse({shift:true})),undefined);
  assert.equal(h.component.handleMouse(mouse({x:8})),undefined);
  assert.equal(h.component.handleMouse(mouse()).handled,true);
  const expanded=h.component.render(120).join('\n');assert.match(expanded,/submitted version/);assert.ok(expanded.indexOf('submitted version')<expanded.indexOf('first actionable'));
  h.component.handleMouse(mouse());assert.doesNotMatch(h.component.render(120).join('\n'),/Executed command/);
  a.state='failed';a.endedAt=performance.now();a.result={content:[{type:'text',text:'Error: first actionable\nlast diagnostic'}],structuredContent:{exit_code:7}};a.latest=undefined;h.view.changed();
  const done=h.component.render(120).join('\n');assert.match(done,/Failed.*Exit 7/);await new Promise(r=>setTimeout(r,20));assert.equal(h.component.render(120).join('\n').match(/Failed · [\d.]+s/)[0],done.match(/Failed · [\d.]+s/)[0]);
  b.controller.abort();h.view.changed();assert.match(h.component.render(120).join('\n'),/Cancelling/);
 }finally{h.close();}
});
test('RPC has no widget requests and completed short waits remove their live surface',()=>{
 const rpc=harness('rpc');try {rpc.jobs.set('id',job('echo exact'));rpc.view.changed();assert.equal(rpc.view.enabled,false);assert.equal(rpc.component,undefined);}finally{rpc.close();}
 const h=harness();try{h.jobs.set('id',job('echo exact'));h.view.changed();assert.ok(h.component);h.jobs.clear();h.view.changed();assert.equal(h.component,undefined);assert.equal(h.view.enabled,false);}finally{h.close();}
});

test('script inspection preserves the executed command and captured output after a file changes', async()=>{
 const {mkdtempSync,writeFileSync,unlinkSync,rmdirSync}=await import('node:fs');
 const {execFileSync}=await import('node:child_process');
 const dir=mkdtempSync('/private/tmp/superbash-script-view-'),file=dir+'/script.sh',raw=dir+'/raw.log';
 const h=harness();try {
  writeFileSync(file,"printf ORIGINAL_EXECUTED_OUTPUT");
  const output=execFileSync('/bin/sh',[file],{encoding:'utf8'});writeFileSync(raw,output);
  writeFileSync(file,"printf REPLACEMENT_NOT_EXECUTED");
  const j=job('sh '+file);j.state='finished';j.endedAt=performance.now();j.result={content:[{type:'text',text:output}],structuredContent:{exit_code:0},details:{fullOutputPath:raw}};
  h.jobs.set('scriptjob',j);h.view.changed();
  assert.doesNotMatch(h.component.render(120).join('\n'),/ORIGINAL_EXECUTED_OUTPUT/);
  h.component.handleMouse(mouse());
  const shown=h.component.render(120).join('\n');
  assert.ok(shown.indexOf('sh '+file)<shown.indexOf(output));
  assert.ok(shown.includes(raw));assert.match(shown,/ORIGINAL_EXECUTED_OUTPUT/);assert.doesNotMatch(shown,/REPLACEMENT_NOT_EXECUTED/);assert.match(shown,/Exit 0/);
 }finally{h.close();unlinkSync(file);unlinkSync(raw);rmdirSync(dir);}
});

test('many jobs remain bounded and direct the user to existing history',()=>{
 const h=harness();try{
  for(let i=0;i<12;i++)h.jobs.set(String(i).padStart(8,'0'),job('sleep '+i));
  h.view.changed();const lines=h.component.render(60);assert.ok(lines.length<40);assert.match(lines.join('\n'),/more jobs/);assert.match(lines.join('\n'),/Ctrl\+O history/);
 }finally{h.close();}
});

test('long submitted scripts use clickable pages without taking keyboard focus',()=>{
 const h=harness();try{
  const script=Array.from({length:40},(_,i)=>'# ORIGINAL_LINE_'+i).join('\n');
  const j=job(script);j.state='finished';j.endedAt=performance.now();j.result={content:[{type:'text',text:'CAPTURED_OUTPUT'}],structuredContent:{exit_code:0}};
  h.jobs.set('pagedjob',j);h.view.changed();h.component.render(60);h.component.handleMouse(mouse());
  let recovered='';
  for(let i=0;i<10;i++){
   const lines=h.component.render(60);recovered+=lines.join('\n');
   const y=lines.findIndex(s=>s.includes('[<]'));if(y<0)break;
   const match=lines[y].match(/(\d+)\/(\d+)/);if(match[1]===match[2])break;
   const result=h.component.handleMouse(mouse({y,x:lines[y].indexOf('[>]')+1}));assert.equal(result.handled,true);assert.equal(result.focus,undefined);
  }
  assert.match(recovered,/ORIGINAL_LINE_0/);assert.match(recovered,/ORIGINAL_LINE_39/);assert.match(recovered,/CAPTURED_OUTPUT/);assert.match(recovered,/State finished/);
 }finally{h.close();}
});
