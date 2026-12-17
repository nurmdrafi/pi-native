// Run from a project with Playwright Chromium installed. No models or external pages.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { settingsPage } from './lib/browser-settings.mjs';

const exec = promisify(execFile);
const runner = fileURLToPath(new URL('../scripts/pi-browser.mjs', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(),'pi-browser-keyboard-'));
const variants = new Set(['/fixed','/bad-keyboard','/bad-mobile']);
const server = createServer((req, res) => {
  if (!variants.has(req.url)) { res.writeHead(404).end(); return; }
  res.setHeader('content-type','text/html; charset=utf-8');
  res.end(settingsPage({badMobile:req.url==='/bad-mobile',badKeyboard:req.url==='/bad-keyboard'}));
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
