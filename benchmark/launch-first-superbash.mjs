// Offline normal-CLI launch probe. The provider never performs network I/O.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = mkdtempSync('/private/tmp/pi-launch-probe-');
const provider = join(dir, 'provider.mjs');
writeFileSync(provider, `
import { writeFileSync } from 'node:fs';
import { createAssistantMessageEventStream } from ${JSON.stringify(import.meta.resolve('@earendil-works/pi-ai'))};
export default function(pi) {
 if (process.env.PI_TIMING === '1') pi.on('before_agent_start', () => {
  console.error('PROBE before_agent_start ' + (performance.timeOrigin + performance.now()));
 });
 const cost = {input:0,output:0,cacheRead:0,cacheWrite:0,total:0};
 pi.registerProvider('local-fixture', {api:'fixture-api',baseUrl:'http://127.0.0.1:1',apiKey:'offline',
 models:[{id:'local',name:'local',input:['text'],cost,contextWindow:32000,maxTokens:100,reasoning:false}],
 streamSimple(m,{messages}) {
  const result = messages.findLast(x=>x.role==='toolResult');
  const done = Boolean(result);
  if (process.env.PI_TIMING === '1' && !done)
   console.error('PROBE first_request ' + (performance.timeOrigin + performance.now()));
  writeFileSync(process.env.PROBE_FILE,JSON.stringify({at:performance.timeOrigin+performance.now(),
    active:pi.getActiveTools(),text:done ? result.content : null})+'\\n',{flag:done?'a':'w'});
  const content=done?{type:'text',text:'Done'}:{type:'toolCall',id:'call-1',name:'superbash',arguments:{command:'printf fixture-ok'}};
  const message={role:'assistant',content:[content],stopReason:done?'stop':'toolUse',provider:m.provider,
    model:m.id,api:m.api,timestamp:Date.now(),usage:{input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0,cost}};
  const s=createAssistantMessageEventStream(); s.push({type:'start',partial:{...message,content:[]}});
  if(done){s.push({type:'text_start',contentIndex:0,partial:message});s.push({type:'text_end',contentIndex:0,content:'Done',partial:message});}
  else{s.push({type:'toolcall_start',contentIndex:0,partial:message});s.push({type:'toolcall_end',contentIndex:0,toolCall:content,partial:message});}
  s.push({type:'done',reason:message.stopReason,message});s.end();return s;
 }});
}
`);
const entries = process.argv.slice(3).map(path => resolve(path));
if (!entries.length) entries.push(join(root, 'extensions/superbash/index.ts'));
const n = Number(process.argv[2] ?? 8);
assert.ok(Number.isInteger(n) && n >= 1 && n <= 50);
const samples = entries.map(() => []);
for (let round = -2; round < n; round++) for (let j = 0; j < entries.length; j++) {
  const arm = ((round + j) % entries.length + entries.length) % entries.length;
  const own = mkdtempSync(join(dir, 'run-'));
  const home = join(own, 'home'), agent = join(own, 'agent'), marker = join(own, 'markers');
  mkdirSync(home); mkdirSync(agent);
  const env = { PATH: `${dirname(process.execPath)}:/usr/bin:/bin:/opt/homebrew/bin`, HOME: home, TMPDIR: own,
    PI_CODING_AGENT_DIR: agent, PI_OFFLINE: '1', PROBE_FILE: marker,
    PGATE_CONFIG: join(root, 'extensions/permission-gate/config.json'),
    ...(process.env.PROBE_TIMING === '1' ? { PI_TIMING: '1' } : {}) };
  const start = performance.timeOrigin + performance.now();
  const child = spawnSync(process.execPath, [join(root,'node_modules/.bin/pi'),'--no-extensions','--no-mcp',
    '--no-skills','--no-prompt-templates','--no-context-files','--tools','superbash',
    '--extension',entries[arm],'--extension',join(root,'extensions/permission-gate/index.ts'),
    '--extension',provider,'--provider','local-fixture','--model','local','--mode','json','--no-session',
    '--','Run fixture'], {cwd:own,env,encoding:'utf8',timeout:15000,maxBuffer:1024*1024});
  assert.equal(child.status, 0, child.stderr || String(child.error));
  const events = child.stdout.trim().split('\n').map(line => JSON.parse(line));
  const calls = events.filter(e => e.type === 'tool_execution_end');
  assert.deepEqual(calls.map(e => [e.toolName, e.isError]), [['superbash', false]]);
  assert.ok(events.some(e => e.type === 'agent_settled'));
  const [first, second] = readFileSync(marker, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(first.active, ['superbash']);
  assert.match(JSON.stringify(second.text), /fixture-ok/);
  if (round >= 0) samples[arm].push({ firstMs: first.at-start, commandMs: second.at-first.at,
    resultMs: second.at-start, text: second.text, timing: env.PI_TIMING ? child.stderr : undefined });
}
function stats(values) {
  const s = [...values].sort((a,b) => a-b), m = Math.floor(s.length/2);
  return { median: +(s.length%2 ? s[m] : (s[m-1]+s[m])/2).toFixed(2), p95: +s[Math.ceil(s.length*.95)-1].toFixed(2) };
}
assert.ok(samples.flat().every(row => JSON.stringify(row.text) === JSON.stringify(samples[0][0].text)));
console.log(JSON.stringify({ dir, n, results: entries.map((entry,i) => ({ entry,
  firstMs: stats(samples[i].map(s=>s.firstMs)), commandMs: stats(samples[i].map(s=>s.commandMs)),
  resultMs: stats(samples[i].map(s=>s.resultMs)), samples: samples[i] })) }, null, 2));
