import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { basename,dirname,isAbsolute,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn,spawnSync } from 'node:child_process';
import { replayTasks } from './fixtures.mjs';

// OMP uses the same frozen exact-edit fixture as Claude. This is a CLI plumbing test, not inference.
const [binary,task='bugfix/t1']=process.argv.slice(2);
const root=fileURLToPath(new URL('../..',import.meta.url));
const nodeDir=dirname(process.execPath);
assert.ok(process.platform==='darwin' && binary && isAbsolute(binary) && Object.hasOwn(replayTasks,task),
  'Usage on macOS: node benchmark/cli-replay/omp.mjs /absolute/path/to/omp [bugfix/t1|bugfix/t2|bugfix/t3]');
const { path:relative, range, edits }=replayTasks[task];
const d=mkdtempSync('/tmp/pi-omp-cli-smoke-');
const home=join(d,'home'), runs=join(d,'runs');
mkdirSync(home);mkdirSync(runs);
function bench(...params){
 const r=spawnSync(process.execPath,[join(root,'benchmark/bench.mjs'),...params,'--runs-root',runs],{encoding:'utf8'});
 assert.equal(r.status,0,r.stdout+'\n'+r.stderr);
 return r.stdout;
}
try {
  const fixtureArm='claude-scripted'; // Reuse the frozen exact-replacement fixture configuration.
  const started=bench('start','--task',task,'--arm',fixtureArm);
  const id=/^runId: (.+)$/m.exec(started)[1];
  const work=join(runs,id,'work');
  const filename=join(work,relative);
  const source=readFileSync(filename,'utf8');
  const org=range?source.split('\n').slice(range.offset-1,range.offset-1+range.limit).join('\n'):source.trimEnd();
  const patched=edits.reduce((body,{oldText:before,newText:after})=>{
    assert.equal(body.split(before).length,2,'scripted edit must have one exact match');
    return body.replace(before,after);
  },org);
  const model='fixture-model';
  const tools=[];
  const toolText=[];
  const calls=[
   {name:'_read',input:{path:relative,...range}},
   {name:'_edit',input:{path:relative,old_string:org,new_string:patched}},
   {name:'_bash',input:{command:'node --test'}},
  ];
  const problems=[];
  let startupProbes=0;
  function send(res,event){res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);}
  const server=createServer(async (req,res)=>{
    try{
      const chunks=[];
      let bytes=0;
      for await(const c of req){
        bytes+=c.length;
        assert.ok(bytes<=2*1024*1024,'scripted endpoint body exceeded 2 MiB');
        chunks.push(c);
      }
      const data=JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(req.method,'POST');
      assert.match(req.url,/^\/v1\/messages(?:\/count_tokens)?(?:\?|$)/);
      if(req.url.includes('/count_tokens')){
        res.writeHead(200,{'content-type':'application/json'});
        res.end('{"input_tokens":1}');
        return;
      }
      if (!tools.length && !data.tools?.length) {
        assert.ok(++startupProbes <= 32, "too many tool-free startup requests");
        res.writeHead(200,{"content-type":"text/event-stream"});
        send(res,{type:"message_start",message:{id:"msg_preflight",type:"message",role:"assistant",model,content:[],stop_reason:null,usage:{input_tokens:1,output_tokens:1}}});
        send(res,{type:"message_delta",delta:{stop_reason:"end_turn",stop_sequence:null},usage:{output_tokens:1}});
        send(res,{type:"message_stop"});
        res.end();
        return;
      }
      const i=tools.length;
      assert.ok(i<=calls.length);
      if(i>0){
        const last=data.messages.at(-1);
        const result=last.content.find(c=>c.type==='tool_result');
        assert.equal(result?.tool_use_id,`toolu_smoke_${i-1}`);
        assert.ok(!result.is_error,JSON.stringify(result));
        const text=typeof result.content==='string'?result.content:
          result.content.filter(block=>block.type==='text').map(block=>block.text).join('\n');
        toolText.push({tool:calls[i-1].name,bytes:Buffer.byteLength(text)});
      }
      const c=calls[i];
      if(c) assert.ok(data.tools?.some(t=>t.name===c.name),JSON.stringify(data.tools?.map(t=>t.name)));
      tools.push(c?.name??'done');
      res.writeHead(200,{'content-type':'text/event-stream'});
      send(res,{type:'message_start',message:{id:`msg_smoke_${i}`,type:'message',role:'assistant',model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:1,output_tokens:1}}});
      const content_block=c?{type:'tool_use',id:`toolu_smoke_${i}`,name:c.name,input:{}}:{type:'text',text:''};
      const delta=c?{type:'input_json_delta',partial_json:JSON.stringify(c.input)}:{type:'text_delta',text:'Synthetic tool sequence complete.'};
      send(res,{type:'content_block_start',index:0,content_block});
      send(res,{type:'content_block_delta',index:0,delta});
      send(res,{type:'content_block_stop',index:0});
      send(res,{type:'message_delta',delta:{stop_reason:c?'tool_use':'end_turn',stop_sequence:null},usage:{output_tokens:2}});
      send(res,{type:'message_stop'});
      res.end();
    }catch(e){problems.push(String(e));res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({type:'error',error:{type:'invalid_request_error',message:String(e)}}));}
  });
  try{
   await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
   const port=server.address().port;
   const profile=`(version 1)(allow default)(deny network*)(allow network-outbound (remote ip "localhost:${port}"))(deny file-write*)(allow file-write* (literal "/dev/null") (subpath "/private/tmp/${basename(d)}"))`;
   const agent=join(home,'.omp','agent');
   mkdirSync(agent,{recursive:true});
   writeFileSync(join(agent,'models.yml'),`providers:\n  fixture:\n    baseUrl: http://127.0.0.1:${port}/v1\n    api: anthropic-messages\n    apiKey: synthetic-local-only\n    models:\n      - { id: fixture-model, name: Fixture, contextWindow: 100000, maxTokens: 4096 }\n`);
   const env={PATH:`${nodeDir}:/usr/bin:/bin`,HOME:home,TMPDIR:d,PI_NO_TITLE:'1',PI_EDIT_VARIANT:'replace'};
   const prompt=started.split('--- task prompt (paste into the agent session) ---\n')[1].split('\n\n--- arm config')[0];
   const launched=performance.now();

   const child=spawn('/usr/bin/sandbox-exec',['-p',profile,binary,'--offline','--no-session','--no-extensions','--no-skills','--no-lsp','--no-pty','--model','fixture/'+model,'--tools','read,edit,bash','--mode','json','--print',prompt],{cwd:work,env,stdio:['ignore','pipe','pipe']});
   const combined=[];
   for(const stream of [child.stdout,child.stderr])stream.on('data',data=>combined.push(data));
   const timer=setTimeout(()=>child.kill('SIGTERM'),14000);
   const status=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);}).finally(()=>clearTimeout(timer));
   const processMs=performance.now()-launched;
   assert.equal(status,0,JSON.stringify({tools,problems,trace:Buffer.concat(combined).toString().slice(-2800)}));
   assert.deepEqual(problems,[]);
   assert.deepEqual(tools,['_read','_edit','_bash','done']);
   assert.equal(toolText.length,calls.length);
   const grade=JSON.parse(bench('grade','--run',id));
   assert.ok(grade.pass,JSON.stringify(grade.checks));
   console.log(JSON.stringify({arm:'omp-scripted',tools,toolText,processMs,startupProbes,
     grade:{...grade,arm:'omp-scripted',fixtureArm},model:'scripted, no inference'}));
  } finally {server.closeAllConnections();server.close();}
} finally {rmSync(d,{recursive:true,force:true});}
