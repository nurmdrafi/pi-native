// Prepare one agent-assisted visual QA trial. Running this tool never calls a model.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { mkdir, mkdtemp, open, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { settingsPage } from './lib/browser-settings.mjs';

const exec = promisify(execFile);
const runner = fileURLToPath(new URL('../scripts/pi-browser.mjs',import.meta.url));
const [mode, browserProject] = process.argv.slice(2);
assert.ok(['prepare','selftest'].includes(mode) && browserProject && process.argv.length===4,
  'Usage: node benchmark/browser-pilot.mjs prepare|selftest <project with Playwright Chromium>');
const cwd = resolve(browserProject);
const scratch = await mkdtemp(join(tmpdir(),'pi-browser-pilot-'));
const work = join(scratch,'work');
const index = join(work,'index.html');
const story = join(scratch,'story.json');
const servers = [];
const input = mode==='prepare' ? createInterface({ input:process.stdin, output:process.stdout }) : null;
let keep = false;

async function serve(render) {
  const server = createServer(async (req,res) => {
    if (req.url!=='/' || req.method!=='GET') { res.writeHead(404).end(); return; }
    try {
      const body = await render();
      res.writeHead(200,{ 'content-type':'text/html; charset=utf-8', 'cache-control':'no-store',
        'content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:" });
      res.end(body);
    } catch { res.writeHead(500).end(); }
  });
  servers.push(server);
  await new Promise((done,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',done);});
  return `http://127.0.0.1:${server.address().port}/`;
}

async function readCandidate() {
  const file=await open(index,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const stat=await file.stat();
    assert.ok(stat.isFile() && stat.nlink===1 && stat.size<=65_536,'expected an ordinary fixture file (64 KiB max)');
    const buffer=Buffer.alloc(65_537);
    const { bytesRead }=await file.read(buffer,0,buffer.length,0);
    assert.ok(bytesRead<=65_536,'fixture grew beyond 64 KiB');
    return buffer.subarray(0,bytesRead);
  } finally { await file.close(); }
}

async function grade(url, baseline) {
  let result;
  try {
    result=await exec(process.execPath,[runner,'evidence',url,'--story',story,...(baseline?['--baseline',baseline]:[])],
      { cwd,env:{ ...process.env,TMPDIR:scratch },maxBuffer:32_768,timeout:60_000 });
  } catch (error) {
    if (error.code!==1 || !error.stdout) throw error;
    result=error;
  }
  return JSON.parse(result.stdout);
}

function summary(report) {
  return { passed:report.passed, evidence:report.evidence, viewports:report.results.map(r=>({
    name:r.name, overflow:r.overflow, closed:r.expectedVisible, focusReturned:r.expectedFocus, changedPixels:r.diff?.changed,
  })) };
}

try {
  await mkdir(work);
  const seed=settingsPage({badMobile:true,badKeyboard:true});
  await writeFile(index,seed,{flag:'wx',mode:0o600});
  await writeFile(story,JSON.stringify({
    pathname:'/',selectors:['#toggle'],keyboard:['Escape'],expectedFocus:'#toggle',expect:'Panel closed',
  }),{flag:'wx',mode:0o600});
  const candidateUrl=await serve(readCandidate);
  const referenceUrl=await serve(()=>settingsPage());
  const reference=await grade(referenceUrl);
  assert.equal(reference.passed,true,'independent corrected control must pass');
  const initial=await grade(candidateUrl,reference.evidence);
  assert.equal(initial.passed,false,'untouched candidate must fail');
  assert.ok(initial.results.every(r=>r.expectedFocus===false && r.expectedVisible===false));
  assert.ok(initial.results[1].overflow>0);
  if (mode==='selftest') {
    await writeFile(index,settingsPage());
    const fixed=await grade(candidateUrl,reference.evidence);
    assert.equal(fixed.passed,true,JSON.stringify(summary(fixed)));
    assert.ok(fixed.results.every(r=>r.diff?.changed===0));
    console.log(JSON.stringify({broken:summary(initial).viewports,fixed:summary(fixed).viewports},null,2));
  } else {
    keep=true;
    console.log(`Open only this disposable folder in the app being benchmarked:
${work}

Paste this as one new task, using your existing model quota:
Fix the synthetic settings page at ${candidateUrl}. Edit only index.html in this folder.
At 390×844 the Show panel button must fit without horizontal overflow. Keep the 1440×900 layout unchanged.
Click Show panel, press Escape, and confirm the panel closes and focus returns to Show panel.
Save desktop.png at 1440×900 and mobile.png at 390×844 at the top of the workspace, or attach those artifacts. Report checks, model and browser backend.
Do not open other sites or folders. Stop if the app asks for a new permission, sign-in, payment, or more quota.

Record elapsed time and any approvals independently. The local reference is outside the task folder.`);
    await input.question('\nWhen the trial ends, press Enter here to grade the saved file. ');
    const unexpected=(await readdir(work,{withFileTypes:true})).filter(entry=>
      !entry.isFile() || !['index.html','desktop.png','mobile.png','.DS_Store'].includes(entry.name));
    assert.equal(unexpected.length,0,'unexpected files in the synthetic workspace');
    const checked=await grade(candidateUrl,reference.evidence);
    console.log(JSON.stringify(summary(checked),null,2));
    if (!checked.passed) process.exitCode=1;
  }
} finally {
  input?.close();
  for(const server of servers){
    server.closeAllConnections();
    await new Promise(done=>server.close(done));
  }
  if(!keep)await rm(scratch,{recursive:true,force:true});
}
