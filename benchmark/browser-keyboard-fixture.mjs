// Run from a project with Playwright Chromium installed. No models or external pages.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const runner = fileURLToPath(new URL('../scripts/pi-browser.mjs', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(),'pi-browser-keyboard-'));
const variants = new Set(['/fixed','/bad-keyboard','/bad-mobile']);
const server = createServer((req, res) => {
  if (!variants.has(req.url)) { res.writeHead(404).end(); return; }
  res.setHeader('content-type','text/html; charset=utf-8');
  res.end(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,">
<title>Workspace settings</title>
<style>body{margin:0;background:#f0f5f5;color:#1e3537;font:16px system-ui;}
main{max-width:620px;margin:48px auto;padding:0 20px;}
button{padding:12px;border:1px solid #1e3537;border-radius:4px;color:inherit;background:white;}
aside{padding:20px;background:#dce9e9;}
${req.url === '/bad-mobile' ? '@media(max-width:460px){button{margin-left:90vw;white-space:nowrap;}}' : ''}
</style><main><h1>Workspace settings</h1>
<button id="toggle" aria-expanded="false" aria-controls="panel">Show panel</button>
<p id="status" aria-live="polite">Panel closed</p>
<aside id="panel" hidden><button id="inside">Panel action</button></aside></main>
<script>
const toggle=document.querySelector('#toggle'),panel=document.querySelector('#panel'),status=document.querySelector('#status');
function set(open){
  panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));
  status.textContent=open?'Panel open':'Panel closed';
  document.querySelector(open?'#inside':'#toggle').focus();
}
toggle.addEventListener('click',()=>set(panel.hidden));
${req.url === '/bad-keyboard' ? '' : "panel.addEventListener('keydown',event=>{if(event.key==='Escape')set(false);});"}
</script></html>`);
});

async function check(pathname) {
  const story = { pathname, selectors:['#toggle'], keyboard:['Escape'], expectedFocus:'#toggle', expect:'Panel closed' };
  const file = join(scratch,pathname.slice(1)+'.json');
  await writeFile(file,JSON.stringify(story));
  const args = [runner,'verify',`http://127.0.0.1:${server.address().port}/`,'--story',file];
  let result;
  try { result = await exec(process.execPath,args,{ timeout:30_000 }); }
  catch (error) {
    if (error.code !== 1 || !error.stdout) throw error;
    result = error;
  }
  return JSON.parse(result.stdout);
}

try {
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const fixed = await check('/fixed');
  assert.equal(fixed.passed,true);
  assert.ok(fixed.results.every(row=>row.expectedVisible && row.expectedFocus));
  const badKeyboard = await check('/bad-keyboard');
  assert.equal(badKeyboard.passed,false);
  assert.ok(badKeyboard.results.every(row=>row.expectedFocus === false && row.expectedVisible === false));
  const badMobile = await check('/bad-mobile');
  assert.equal(badMobile.passed,false);
  assert.equal(badMobile.results[0].overflow,0);
  assert.ok(badMobile.results[1].overflow>0);
  console.log(JSON.stringify({ fixed:fixed.results, badKeyboard:badKeyboard.results, badMobile:badMobile.results },null,2));
} finally {
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await rm(scratch,{ recursive:true,force:true });
}
