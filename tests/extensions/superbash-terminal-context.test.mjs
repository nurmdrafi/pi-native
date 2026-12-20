import assert from 'node:assert/strict';
import { findPackageJSON } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import register, { __resetDaemonForTest } from '../../extensions/superbash/index.ts';

const sdk = dirname(findPackageJSON('@earendil-works/pi-coding-agent', import.meta.url));
const { initTheme, theme } = await import(pathToFileURL(join(sdk, 'dist/modes/interactive/theme/theme.js')).href);
initTheme();
let tool;
register({ registerTool(t) { tool = t; }, on() {} });
const clean = text => text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
function draw(result, args, expanded=false, width=60, state={}) {
 return clean(tool.renderResult(result, {expanded,isPartial:false}, theme,
  {args,state,showImages:false,isError:Boolean(result.isError),durationMs:200,invalidate(){}}).render(width).join('\n'));
}

test('test failure summaries remain explicit alongside shell exit zero', () => {
 const text='12: Test Files 1 failed | 1 passed (2)\n13: Tests 3 failed | 3 passed (6)\nfixture commit';
 const result={content:[{type:'text',text}],structuredContent:{exit_code:0}};
 const original=structuredClone(result);
 for (const width of [60,120]) for(const expanded of [false,true]) {
  const output=draw(result,{command:'rg tests log; git log -1 --oneline'},expanded,width);
  assert.match(output,/Exit 0/);
  assert.match(output,/Test failures reported in output/);
  assert.match(output,/Tests 3 failed/);
 }
 assert.deepEqual(result,original);
 assert.doesNotMatch(draw({content:[{type:'text',text:'Tests 6 passed (6)'}]},{command:'test'}),/Test failures reported/);
});

test('only generated temporary recovery paths shorten, with exact commands on expansion', () => {
 const path='/var/folders/ab/long-temporary-directory/T/superbash-recovery-123-456.log';
 const command=`rg -n 'Map.test.tsx|Test Files|Tests ' ${path} | cut -c1-200 | tail -13; git diff --cached --check; git log -1 --oneline`;
 const args={command};
 const call=expanded=>clean(tool.renderCall(args,theme,{expanded}).render(1000).join('\n'));
 assert.doesNotMatch(call(false),/long-temporary-directory/);
 assert.match(call(false),/superbash-recovery-123-456\.log/);
 assert.ok(call(true).replaceAll('\n','').includes(command));
 for(const ordinary of ['/project/superbash-recovery-123-456.log','/tmp/ordinary.log','/tmp/superbash-recovery-word-456.log',
  '/tmp/superbash-recovery-123-456.log.bak','/tmp/superbash-recovery-123-456.log/child'])
  assert.ok(clean(tool.renderCall({command:`cat ${ordinary}`},theme,{expanded:false}).render(120).join('')).includes(ordinary));
 assert.equal(args.command,command);
});

test('wrapped job output cannot push identity or elapsed time out of the collapsed preview', async () => {
 try {
  const command=`printf '%s\\n' '${'React error-boundary diagnostic '.repeat(8)}OUTPUT_ONLY_TAIL'; sleep 0.7; printf changed; sleep 0.5`;
  const first=await tool.execute('start',{command,waitMs:0},undefined,undefined,{cwd:process.cwd()});
  const id=first.content[0].text.match(/Job ([a-f0-9-]+):/)[1];
  const args={command:id,action:'status'};
  const result=await tool.execute('status',{...args,waitMs:150},undefined,undefined,{cwd:process.cwd()});
  const original=structuredClone(result);
  const pollState={};
  for(const width of [60,120]) {
   const output=draw(result,args,false,width,pollState);
   assert.match(output,/Running · \d+\.\ds/);
   assert.match(output,/New output/);
   assert.match(output,/\$ printf/);
   assert.match(output,/OUTPUT_ONLY_TAIL/);
  }
  assert.deepEqual(result,original);
  const unchanged=await tool.execute('quiet',args,undefined,undefined,{cwd:process.cwd()});
  assert.match(draw(unchanged,args),/No new output/);
  const done=await tool.execute('done',{...args,waitMs:2500},undefined,undefined,{cwd:process.cwd()});
  const state={};
  const initial=draw(done,args,false,60,state);
  assert.match(initial,/Finished · \d+\.\ds/);
  const repeat=await tool.execute('repeat',args,undefined,undefined,{cwd:process.cwd()});
  assert.match(draw(repeat,args),/No new output/);
  assert.match(draw(repeat,args,true),/changed/);
  assert.equal(draw(done,args,false,60,state),initial);
 } finally { __resetDaemonForTest(); }
});
