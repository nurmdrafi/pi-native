// Synthetic, model-free benchmark. Run only against the disposable local fixture; see benchmark/runs/browser-gallery-replay-2026-12-31.md.
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile,rm,mkdir} from 'node:fs/promises';
import net from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const [root,repo,chromePath='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']=process.argv.slice(2);
const mcpBin=join(repo,'extensions/chrome-devtools-mcp/node_modules/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js');
const profile=join(root,'profile');
const fixture=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Trip gallery fixture</title><style>*{box-sizing:border-box}body{margin:16px;font:16px Arial;color:#123;background:#eef3f8}main{max-width:1100px;margin:auto}button{padding:10px 18px;margin:4px}button[aria-pressed=true]{background:#146ca4;color:#fff}.gallery{display:flex;flex-wrap:wrap;gap:12px}figure{margin:0;width:180px;background:white;border:1px solid #ddd;padding:10px}img{display:block;width:100%;height:110px}figcaption{padding-top:8px}h2{font-size:20px}</style><main><h1>Trip attachment review</h1><button id="a" aria-pressed="true">Trip A</button><button id="b" aria-pressed="false">Trip B</button><section id="details" aria-label="Attachments"></section></main><script>const panel=document.querySelector('#details');let clicks=0;const art='data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="160" height="110"%3E%3Crect width="160" height="110" fill="%23588b9d"/%3E%3C/svg%3E';function select(t){document.querySelector('#a').setAttribute('aria-pressed',String(t==='A'));document.querySelector('#b').setAttribute('aria-pressed',String(t==='B'));panel.innerHTML=t==='A'?'<h2>Trip A attachments</h2><div class="gallery">'+['Document One','Document Two','Document Three'].map((label,i)=>'<figure><img alt="synthetic reference '+i+'" src="'+art+'"><figcaption>'+label+'</figcaption></figure>').join('')+'</div>':'<h2>Trip B attachments</h2><p role="status">No attachments</p>';}select('A');for(const t of ['A','B'])document.querySelector('#'+t.toLowerCase()).onclick=()=>{clicks++;document.body.dataset.clicks=clicks;select(t);};</script>`;
const server=createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:"});res.end(fixture);});
let chrome,bridge;
const sha=x=>createHash('sha256').update(x).digest('hex');
function ask(sock,req){return new Promise((resolve,reject)=>{let buf='';const c=net.createConnection(sock);c.setEncoding('utf8');c.on('connect',()=>c.write(JSON.stringify(req)+'\n'));c.on('data',d=>{buf+=d;if(buf.includes('\n')){c.end();try{resolve(JSON.parse(buf.split('\n')[0]));}catch(e){reject(e)}}});c.on('error',reject);c.setTimeout(25000,()=>{c.destroy();reject(Error('socket timeout'));});});}
const uid=(r,label)=>{const line=r.text.split('\n').find(x=>x.includes('button "'+label+'"'));assert.ok(line,r.text);return line.match(/uid=(\d+_\d+)/)[1]};
const values=r=>{const m=r.text.match(/\x60\x60\x60json\s*([\s\S]*?)\x60\x60\x60/);return JSON.parse(m?m[1]:r.text);};
try{
server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
chrome=spawn(chromePath,['--headless','--disable-background-networking','--disable-component-update','--no-first-run','--no-default-browser-check','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<200&&!port;i++){try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0])}catch{}if(!port)await delay(100)}
assert.ok(port,'isolated Chrome failed');process.env.CHROME_USER_DATA_DIR=profile;
const results=[];
for(const arm of ['before','official','after','after','official','before']){
 const {createBridge}=await import(join(root,arm==='official'?'before':arm,'extensions/chrome-devtools-mcp/bridge-core.mjs'));
 const sock=join(root,'b.sock');bridge=createBridge({sockPath:sock,mcpBin,errFile:join(root,'mcp.log'),args:['--browserUrl=http://127.0.0.1:'+port,'--usageStatistics=false','--no-performance-crux','--experimentalStructuredContent'],pendingMs:15000,timeoutMs:15000});await bridge.listen();
 for(const [width,height] of [[1440,900],[390,844]]){
  const stats={arm,width,height,calls:0,bytes:0,ms:0,assertions:0};
  const session=arm+'-'+width+'-'+results.length;let pageId;
  async function call(tool,args,level,measure=true){const t=performance.now();const r=await ask(sock,{tool,args,access:{session,level,origin}});assert.ok(!r.error&&!r.isError,JSON.stringify({tool,error:r.error,text:r.text}));if(measure){stats.calls++;stats.bytes+=Buffer.byteLength(r.text??'');stats.ms+=performance.now()-t}return r}
  const open=await call('new_page',{url:origin},'open',false);pageId=open.structured.ownedPage;
  await call('emulate',{pageId,viewport:width+'x'+height+'x1'},'interact',false);
  const lookup=async(text,role)=>call('__find__',{pageId,text,role,exact:true},'inspect');
  const check=(s)=>{assert.ok(s);stats.assertions++};
  const proof=async(checks)=>values(await call('__probe__',{pageId,checks},'developer',false));
  const t0=performance.now();
  for(const [label,target,role] of [['Trip B','No attachments','StaticText'],['Trip A','Trip A attachments','heading']]){
    const id=uid(await lookup(label,'button'),label);
    let result;
    if(arm==='after') result=await call('click',{pageId,uid:id,afterFind:{text:target,exact:true}},'interact');
    else if(arm==='official') result=await call('click',{pageId,uid:id,includeSnapshot:true},'interact');
    else {await call('click',{pageId,uid:id},'interact');result=await call('__find__',{pageId,text:target,exact:true},'inspect');}
    await check(result.text.includes('"'+target+'"'));
    const a=label==='Trip A';const state=await proof([{selector:a?'#a[aria-pressed="true"]':'#b[aria-pressed="true"]',kind:'count'},{selector:'figure',kind:'count'},{selector:'h2',kind:'textIncludes',text:label+' attachments'},{selector:a?'figure figcaption':'[role=status]',kind:'visible'}]);
    check(JSON.stringify(state)===JSON.stringify([1,a?3:0,true,true]));
  }
  stats.task_wall_ms=performance.now()-t0;
  const boxes=await proof([{selector:'figure:first-child img',kind:'box'},{selector:'figure:first-child figcaption',kind:'box'},{selector:'figure:nth-child(3)',kind:'box'},{selector:'main',kind:'box'},{selector:'body[data-clicks="2"]',kind:'count'}]);
  check(boxes[0][1]+boxes[0][3]<=boxes[1][1]);check(boxes[2][0]+boxes[2][2]<=width);check(boxes[4]===1);if(width===390)check(boxes[2][1]>boxes[0][1]);
  const shot=await call('take_screenshot',{pageId,format:'png'},'inspect',false);const png=Buffer.from(shot.images[0].data,'base64');stats.pngSha=sha(png);stats.pngSize=[png.readUInt32BE(16),png.readUInt32BE(20)];assert.deepEqual(stats.pngSize,[width,height]);stats.boxes=boxes;results.push(stats);
  await call('close_page',{pageId},'interact',false);
 }
 bridge.close();bridge=null;await delay(100);
}
for(const width of [1440,390]){const group=results.filter(x=>x.width===width);assert.equal(new Set(group.map(x=>x.pngSha)).size,1,'pixel screenshot differs');assert.equal(new Set(group.map(x=>JSON.stringify(x.boxes))).size,1,'geometry differs');}
console.log(JSON.stringify({results,quality:'identical screen PNG hashes and geometry per viewport',scope:'synthetic; no model; before=separate click/lookup, official=bundled snapshot on predecessor, after=compact bundled click/lookup; counts exclude setup, proof and screenshots'},null,2));
}finally{bridge?.close();if(chrome?.exitCode===null){chrome.kill();await Promise.race([once(chrome,'close'),delay(3000)]);}server.closeAllConnections();server.close();}
