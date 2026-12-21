import assert from 'node:assert/strict';
import { visibleWidth } from '@earendil-works/pi-tui';
import { findPackageJSON } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import register, { __resetDaemonForTest } from '../../extensions/superbash/index.ts';

const sdk = dirname(findPackageJSON('@earendil-works/pi-coding-agent', import.meta.url));
const { initTheme, theme } = await import(pathToFileURL(join(sdk, 'dist/modes/interactive/theme/theme.js')).href);
initTheme();
let tool;
const handlers = new Map();
register({ registerTool(t) { tool = t; }, on(name, fn) { handlers.set(name, fn); } });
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

test('terminal highlights diagnostic and diff lines without changing their text', () => {
 const render=(text,expanded,lastComponent)=>tool.renderResult({content:[{type:'text',text}]},
  {expanded,isPartial:false},theme,{args:{command:'fixture'},state:{},lastComponent,showImages:false,isError:false,invalidate(){}});
 for(const expanded of [false,true]) {
  const diagnostic=render('1:FAIL Map.test.tsx\n2:Test Files 1 failed | 1 passed\nWARNING: retries exhausted',expanded);
  const styled=diagnostic.render(80).join('\n');
  assert.ok(styled.includes(theme.fg('error','1:FAIL Map.test.tsx')));
  assert.ok(styled.includes(theme.fg('error','2:Test Files 1 failed | 1 passed')));
  assert.ok(styled.includes(theme.fg('warning','WARNING: retries exhausted')));
  const hunk='@@ -1 +1 @@';
  const diff=render(`${hunk}\n\x1b[35m-old value\x1b[0m\n+new value`,expanded,diagnostic);
  const lines=diff.render(80).join('\n');
  assert.ok(lines.includes(theme.fg('accent',hunk)));
  assert.ok(lines.includes(theme.fg('toolDiffRemoved','-old value')));
  assert.ok(lines.includes(theme.fg('toolDiffAdded','+new value')));
  assert.equal(clean(lines).trim().split('\n').map(line=>line.trimEnd()).join('\n'),`${hunk}\n-old value\n+new value`);
  assert.doesNotMatch(lines,/\x1b\[35m/);
  assert.ok(render('+ordinary output',expanded,diff).render(80).join('\n').includes(theme.fg('toolOutput','+ordinary output')));
 }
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

test('long and multiline tool calls use one collapsed row and retain the full command on expand', () => {
 const command=`printf '%s' '${'診断 '.repeat(25)}'; git status --porcelain`;
 const multiline='git status --porcelain\ngit diff --stat';
 const call=(command,expanded,width)=>tool.renderCall({command},theme,{expanded}).render(width).map(line=>clean(line).trimEnd());
 for(const width of [40,80]) {
  const collapsed=call(command,false,width);
  assert.equal(collapsed.length,1);
  assert.match(collapsed[0],/^superbash printf .*\.\.\.$/);
  assert.ok(visibleWidth(collapsed[0])<=width);
  assert.ok(!collapsed[0].includes('git status'));
 }
 assert.equal(call(command,true,200).join('\n'),`superbash ${command}`);
 assert.deepEqual(call(multiline,false,80),['superbash git status --porcelain ...']);
 assert.deepEqual(call(multiline,true,80),['superbash git status --porcelain','git diff --stat']);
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

test('TUI jobs stay in the transcript and keep native keyboard expansion', async () => {
 const widgets = [];
 const ui = {setWidget(...args) { widgets.push(args); }};
 handlers.get('session_start')?.({}, {mode:'tui',ui});
 try {
  const command = "sleep 0.25; printf '%s\\n' inline-only-{1,2,3,4,5,6,7,8}";
  // Use portable shell, since the headless job runner may use /bin/sh.
  const script = command.replace("inline-only-{1,2,3,4,5,6,7,8}", "inline-only-1 inline-only-2 inline-only-3 inline-only-4 inline-only-5 inline-only-6 inline-only-7 inline-only-8");
  const launch = await tool.execute('inline-start',{command:script,waitMs:0},undefined,undefined,{cwd:process.cwd()});
  const id = /Job ([a-f0-9-]+): running/.exec(launch.content[0].text)?.[1];
  assert.ok(id);
  const args = {command:id,action:'status',waitMs:1800};
  const result = await tool.execute('inline-finished',args,undefined,undefined,{cwd:process.cwd()});
  const state = {};
  const collapsed = draw(result,args,false,100,state);
  const expanded = draw(result,args,true,100,state);
  assert.match(collapsed,/Finished .*Exit 0/);
  assert.match(collapsed,/inline-only-8/);
  assert.match(expanded,/^[$] sleep 0\.25; printf/m);
  assert.match(expanded,/^inline-only-1 *$/m);
  assert.doesNotMatch(collapsed + expanded,/Superbash jobs|click \[\+\]|full history/);
  assert.deepEqual(widgets,[]);
 } finally {
  handlers.get('session_shutdown')?.();
  __resetDaemonForTest();
 }
});
