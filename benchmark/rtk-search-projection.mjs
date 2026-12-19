// Offline projection only: never changes Superbash or its default execution path.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const repo=fileURLToPath(new URL('../',import.meta.url));
const binary=resolve(repo,'bin/superbash');
const candidate=process.argv[2];
const root=mkdtempSync('/private/tmp/freehand-rg-projection.');
const fixedArgs=['--no-config','--color=never','--no-heading','--sort','path','-nH','-F','--'];
const quote=x=>"'"+x.replaceAll("'","'\\''")+"'";
const nbytes=x=>Buffer.byteLength(x);
const badControl=/[\x00-\x08\x0b-\x1f\x7f]/u;

function project({format,status,stderr,raw,files,receipt}) {
  if(format!=='explicit-files' || status!==0 || stderr || !raw.endsWith('\n') || badControl.test(raw)
      || files.some(path=>path.includes(':')||badControl.test(path)))return null;
  const known=new Set(files);
  const groups=[];
  const tuples=[];
  for(const line of raw.slice(0,-1).split('\n')){
   const m=/^([^:]+):([1-9][0-9]*):(.*)$/u.exec(line);
   if(!m||!known.has(m[1]))return null;
   const [,path,number,body]=m;
   tuples.push([path,number,body]);
   if(groups.at(-1)?.path!==path)groups.push({path,rows:[]});
   groups.at(-1).rows.push([number,body]);
  }
  const result=groups.map(g=>'File '+JSON.stringify(g.path)+'\n'+g.rows.map(([line,body])=>line+':'+body).join('\n')).join('\n')+'\n[Full output: '+receipt+']';
  if(nbytes(result)>2048 || result.split('\n').length>40 || nbytes(result)>nbytes(raw)*.8)return null;
  const decoded=[];
  let path;
  for(const line of result.split('\n').slice(0,-1)){
   if(line.startsWith('File '))path=JSON.parse(line.slice(5));
   else{const m=/^([1-9][0-9]*):(.*)$/u.exec(line);assert(m);decoded.push([path,m[1],m[2]]);}
  }
  assert.deepEqual(decoded,tuples);
  assert.equal(decoded.map(t=>t.join(':')).join('\n')+'\n',raw);
  return {result,matches:tuples.length};
}
const paths=['packages/customer-experience/platform/src/features/checkout/components/cart/retry-policy.ts',
 'packages/customer-experience/platform/src/features/checkout/components/cart/second.ts',
 'packages/customer-experience/platform/src/features/checkout/components/cart/third.ts'];
const setup=(box,path,n)=>{const f=join(box,path);mkdirSync(dirname(f),{recursive:true});writeFileSync(f,Array.from({length:n},(_,i)=>'needle '+i+' [café]: interface line').join('\n')+'\n')};
const cases=[
 {name:'dense one file',files:[paths[0]],counts:[24],expect:true},
 {name:'dense multiple files',files:paths,counts:[7,7,7],expect:true},
 {name:'short path with one hit',files:['src/x.ts'],counts:[1],expect:false},
 {name:'one hit per file',files:paths,counts:[1,1,1],expect:false},
 {name:'too many matches',files:[paths[0]],counts:[48],expect:false},
 {name:'ambiguous filename',files:['src/name:12:piece.ts'],counts:[12],expect:false},
 {name:'JSON output',files:[paths[0]],counts:[12],format:'json',expect:false},
 {name:'no match',files:[paths[0]],counts:[5],format:'no-match',expect:false},
 {name:'pipeline',files:[paths[0]],counts:[24],format:'pipeline',expect:false},
 {name:'Unicode path with spaces',files:[paths[0].replace('cart/','panier café/')],counts:[24],expect:true},
 {name:'missing explicit file',files:['src/missing.ts'],counts:[0],format:'missing',expect:false}
];
try{
 const result=[];
 for(const [i,fixture] of cases.entries()){
  const box=join(root,String(i));mkdirSync(box);
  if(fixture.format!=='missing')fixture.files.forEach((file,k)=>setup(box,file,fixture.counts[k]));
  const env={HOME:box,TMPDIR:box,PATH:process.env.PATH,LANG:'C'};
  const format=fixture.format??'explicit-files';
  const args=['rg',...(format==='json'?['--json','--sort','path','-F','--']:fixedArgs),format==='no-match'?'absent':'needle',...fixture.files];
  const cmd=args.map(quote).join(' ')+(format==='pipeline'?' | head -n 3':'');
  const raw=spawnSync('/bin/sh',['-c',cmd],{cwd:box,env,encoding:'utf8',timeout:10000});
  const native=spawnSync(binary,['--serve'],{cwd:box,env,input:JSON.stringify({id:i,command:cmd,cwd:box,env,timeout:10})+'\n',encoding:'utf8',timeout:12000,maxBuffer:2*1024*1024});
  assert.equal(native.status,0,native.stderr);
  const out=native.stdout.trim().split('\n').map(JSON.parse).find(x=>typeof x.exit_code==='number');assert(out);
  assert.equal(out.exit_code,raw.status);
  const receipt=out.fullOutputPath??join(box,'projection-raw.log');
  const same=(text)=>format==='json'? text.trim().split('\n').map(line=>JSON.stringify(JSON.parse(line),(k,v)=>['elapsed','elapsed_total'].includes(k)?undefined:v)).join('\n'):text;
  if(out.fullOutputPath)assert.equal(same(readFileSync(receipt,'utf8')),same(raw.stdout));
  else writeFileSync(receipt,raw.stdout);
  const grouped=project({format,status:raw.status,stderr:raw.stderr,raw:raw.stdout,files:fixture.files,receipt});
  assert.equal(Boolean(grouped),fixture.expect,fixture.name);
  let enabled;
  if (candidate) {
    const invoke=(enabled)=>{
     const choice={...env,SUPERBASH_GROUP_SEARCH:enabled?'1':'0'};
     const reply=spawnSync(candidate,['--serve'],{cwd:box,env:choice,
      input:JSON.stringify({id:i,command:cmd,cwd:box,env:choice,timeout:10})+'\n',encoding:'utf8',timeout:12000,maxBuffer:2*1024*1024});
     assert.equal(reply.status,0,reply.stderr);
     const found=reply.stdout.trim().split('\n').map(JSON.parse).find(x=>typeof x.exit_code==='number');
     assert(found);
     assert.equal(found.exit_code,out.exit_code);
     assert.equal(same(found.structured_output),same(out.structured_output));
     if(found.fullOutputPath)assert.equal(same(readFileSync(found.fullOutputPath,'utf8')),same(raw.stdout));
     return found;
    };
    const normalized=x=>x.replace(/\[Full output: [^\]]+\]/g,'[Full output: saved]');
    const disabled=invoke(false); enabled=invoke(true);
    if(format!=='json')assert.equal(normalized(disabled.text),normalized(out.text));
    assert.equal(enabled.compression?.strategy==='grouped-search',fixture.expect,fixture.name);
    if(grouped)assert.equal(normalized(enabled.text),normalized(grouped.result));
    else if(format!=='json')assert.equal(normalized(enabled.text),normalized(disabled.text));

  }
  result.push({case:fixture.name,exit:raw.status,rawBytes:nbytes(raw.stdout),currentBytes:nbytes(out.text),
    nativeCandidateBytes:enabled?nbytes(enabled.text):null,grouped:enabled?enabled.compression?.strategy==='grouped-search':null,currentHasFullOutputReceipt:!!out.fullOutputPath,currentExactMatchLines:format==='explicit-files'?out.text.split('\n').filter(line=>fixture.files.some(path=>line.startsWith(path+':'))).length:null,projectedBytes:grouped?nbytes(grouped.result):null,
    exactMatchesPreserved:grouped?.matches??null});
 }
 console.log(JSON.stringify(result,null,2));
}finally{rmSync(root,{recursive:true,force:true});}
