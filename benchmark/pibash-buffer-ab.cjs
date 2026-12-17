const {spawnSync}=require('node:child_process');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const [before,after,n='20']=process.argv.slice(2);
const count=Number(n);
if(process.platform!=='darwin'||!before||!after||!Number.isInteger(count)||count<3||count>100)throw Error('macOS usage: node benchmark/pibash-buffer-ab.cjs OLD_BINARY NEW_BINARY [3..100]');
const binaries={before:path.resolve(before),after:path.resolve(after)};
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pibash-buffer-'));
try {
const env={HOME:dir,TMPDIR:dir,PATH:'/usr/bin:/bin',SHELL:'/bin/sh',LANG:'C'};
const samples={};
for(const [name, bytes] of [['short',64],['large',896*1024]]) {
 const fixture=Buffer.from('x'.repeat(39)+'\n');
 const body=Buffer.alloc(Math.ceil(bytes/40)*40);
 for(let i=0;i<body.length;i+=40)fixture.copy(body,i);
 fs.writeFileSync(path.join(dir,'lines'),body);
 const input=JSON.stringify({id:{name,n:7},command:'/bin/cat lines',cwd:dir,env,timeout:4})+'\n';
 samples[name]={before:[],after:[]};
 for(let i=0;i<count;i++){
  let reference;
  for(const arm of (i%2 ? ['after','before'] : ['before','after'])) {
   const t=performance.now();
   const r=spawnSync('/usr/bin/time',['-l',binaries[arm],'--serve'],{input,encoding:'utf8',env,cwd:dir,timeout:12000,maxBuffer:3*1024*1024});
   const ms=performance.now()-t;
   assert.equal(r.status,0,r.stderr);
   const p=JSON.parse(r.stdout);
   assert.ok(p.ok);assert.equal(p.exit_code,0);
   assert.equal(p.structured_output,body.toString());
   if(p.fullOutputPath){assert.ok(fs.readFileSync(p.fullOutputPath).equals(body));fs.unlinkSync(p.fullOutputPath);}
   let wire=r.stdout.replace(/"wall_time_seconds":[0-9.e+\-]+/g,'"wall_time_seconds":0');
   if(p.fullOutputPath) wire=wire.replaceAll(p.fullOutputPath,'RECOVERY_PATH');
   if(reference===undefined)reference=wire;else assert.equal(wire,reference);
   const rss=Number(r.stderr.match(/(\d+)\s+maximum resident set size/)[1]);
   samples[name][arm].push({rss,ms});
  }
 }
}
const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
for(const [fixture,arms] of Object.entries(samples))for(const [arm,rows] of Object.entries(arms))console.log(fixture,arm,'p50RSS',median(rows.map(r=>r.rss)),'p50Ms',median(rows.map(r=>r.ms)).toFixed(3),'N',rows.length);
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
