import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync,mkdtempSync,rmSync,writeFileSync } from 'node:fs';
import { basename,dirname,isAbsolute,join } from 'node:path';
import { spawn } from 'node:child_process';
// Only exercises the Responses transport. No agent tools are requested.
const [binary]=process.argv.slice(2);
assert.ok(process.platform==='darwin' && binary && isAbsolute(binary),
  'Usage on macOS: node benchmark/cli-replay/codex-preflight.mjs /absolute/path/to/codex');
const d=mkdtempSync('/tmp/pi-codex-preflight-');
const home=join(d,'home'), codexHome=join(d,'codex'), work=join(d,'work');
for(const x of [home,codexHome,work])mkdirSync(x);
const marker='Pi Native local transport check.';
const requests=[];
const server=createServer(async (req,res)=>{
 try{
  const chunks=[];
  let bytes=0;
  for await (const chunk of req){
    bytes+=chunk.length;
    assert.ok(bytes<=2*1024*1024,'scripted endpoint body exceeded 2 MiB');
    chunks.push(chunk);
  }
  requests.push(req.url);
  assert.equal(req.method,'POST');
  assert.match(req.url,/^\/v1\/responses(?:\?|$)/);
  assert.equal(requests.length,1);
  const request=JSON.parse(Buffer.concat(chunks));
  assert.ok(JSON.stringify(request.input).includes('transport only'));
  const item={id:'msg_local',type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:marker,annotations:[]}]};
  const response={id:'resp_local',object:'response',created_at:Date.now()/1000|0,model:request.model,status:'completed',output:[item],usage:{
     input_tokens:1,input_tokens_details:{cached_tokens:0},output_tokens:1,output_tokens_details:{reasoning_tokens:0},total_tokens:2,
  }};
  res.writeHead(200,{'content-type':'text/event-stream'});
  for(const event of [
    {type:'response.created',response:{...response,status:'in_progress',output:[]}},
    {type:'response.output_item.added',output_index:0,item:{...item,status:'in_progress',content:[]}},
    {type:'response.output_text.delta',output_index:0,content_index:0,item_id:item.id,delta:marker},
    {type:'response.output_item.done',output_index:0,item},
    {type:'response.completed',response},
  ]) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  res.end();
 }catch(e){res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({error:{message:String(e)}}));}
});
try{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const port=server.address().port;
 writeFileSync(join(codexHome,'config.toml'),`model_provider = "fixture"\nmodel = "gpt-5.4-mini"\n[model_providers.fixture]\nname = "Local fixture"\nbase_url = "http://127.0.0.1:${port}/v1"\nwire_api = "responses"\nenv_key = "FIXTURE_API_KEY"\n`);
 const profile=`(version 1)(allow default)(deny network*)(allow network-outbound (remote ip "localhost:${port}"))(deny file-write*)(allow file-write* (literal "/dev/null") (subpath "/private/tmp/${basename(d)}"))`;
 const env={PATH:`${dirname(process.execPath)}:/usr/bin:/bin`,HOME:home,CODEX_HOME:codexHome,TMPDIR:d,FIXTURE_API_KEY:'synthetic-no-network',NO_COLOR:'1'};
 const child=spawn('/usr/bin/sandbox-exec',['-p',profile,binary,'exec','--ephemeral','--skip-git-repo-check','--sandbox','workspace-write','--json','Check transport only, without tools.'],{cwd:work,env,stdio:['ignore','pipe','pipe']});
 const out=[],err=[];
 child.stdout.on('data',d=>out.push(d));child.stderr.on('data',d=>err.push(d));
 const timer=setTimeout(()=>child.kill('SIGTERM'),12000);
 const exit=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);}).finally(()=>clearTimeout(timer));
 const lines=Buffer.concat(out).toString().trim().split('\n');
 const events=lines.filter(Boolean).map(line=>JSON.parse(line));
 assert.equal(exit,0,JSON.stringify({requests,events,err:Buffer.concat(err).toString().slice(-1700)}));
 assert.equal(requests.length,1);
 assert.ok(events.some(event=>event.item?.text===marker),JSON.stringify(events));
 assert.ok(events.some(event=>event.type==='turn.completed'));
 console.log(JSON.stringify({transport:'Codex Responses loopback',requests:requests.length,completed:true,providerInference:false}));
}finally{server.closeAllConnections();server.close();rmSync(d,{recursive:true,force:true});}
