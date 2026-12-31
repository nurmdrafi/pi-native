import test from 'node:test';
import assert from 'node:assert/strict';
import {flowHealth,lastRecordedBranch} from '../../skills/session-audit/scripts/flow-health.mjs';
let next=0;
const entry=(type,parentId,fields={})=>({type,id:String(++next),parentId,timestamp:'2026-12-31T10:00:00Z',...fields});
const message=(parentId,role,content,fields={})=>entry('message',parentId,{message:{role,content,...fields}});
test('last leaf excludes abandoned branch; includes large custom message but not state data or image bytes',()=>{
 const root=message(null,'user','question');
 const abandoned=message(root.id,'user','x'.repeat(20000));
 const custom=entry('custom_message',root.id,{content:'x'.repeat(18000),display:false});
 const state=entry('custom',custom.id,{data:'y'.repeat(50000)});
 const tool=message(state.id,'toolResult',[{type:'text',text:'a'.repeat(17000)},{type:'image',data:'b'.repeat(200000)}],{toolName:'superbash',toolCallId:'1',details:{fullOutputPath:'/tmp/superbash-recovery-123-1798715786591984000.log'}});
 const model=message(tool.id,'assistant',[{type:'toolCall',id:'2',name:'superbash',arguments:{command:'sed -n 1,5p /tmp/*1798715786591984000.log'}}],{usage:{input:100,cacheRead:100000,output:100}});
 const r=flowHealth([root,abandoned,custom,state,tool,model]);
 assert.equal(r.branchEntries,5);assert.equal(r.allLinkedEntries,6);
 assert.equal(r.loggedContent.unknown_user_origin.large,0);
 assert.equal(r.loggedContent.extension_custom_message.large,1);
 assert.equal(r.loggedContent.tool_result.bytes,17000);
 assert.equal(r.stateOnlyEntries,1);assert.equal(r.model.over100k,1);assert.equal(r.shell.spillResults,1);assert.equal(r.shell.recoveryMentions,1);
});
test('user boundary resets spill correlation; compound flag not an independence or savings claim',()=>{
 const root=message(null,'toolResult',[{type:'text',text:'out'}],{toolName:'superbash',details:{fullOutputPath:'/tmp/a.log'}});
 const user=message(root.id,'user','new request');
 const model=message(user.id,'assistant',[{type:'toolCall',id:'c',name:'superbash',arguments:{command:'cat /tmp/a.log; echo ok'}}]);
 const r=flowHealth([root,user,model]);assert.equal(r.shell.recoveryMentions,0);assert.equal(r.shell.compoundCandidates,1);assert.equal(r.model.singleToolTurns,1);
});
test('missing parent and cycle are unknown, not fabricated evidence',()=>{
 assert.equal(lastRecordedBranch([entry('message','missing')]),null);
 const a=entry('message',null);a.parentId=a.id;assert.equal(flowHealth([a]).branch,'unknown');
});
test('duplicate responses/results not counted, context edits and compaction explicitly flagged',()=>{
 const a=message(null,'assistant',[],{responseId:'same',usage:{input:2}});
 const dup=message(a.id,'assistant',[],{responseId:'same',usage:{input:2}});
 const edit=entry('context_edit',dup.id,{targetId:a.id,replacement:null});
 const compact=entry('compaction',edit.id,{summary:'summary'});
 const r=flowHealth([a,dup,edit,compact]);
 assert.equal(r.model.responses,1);assert.equal(r.model.input,2);assert.equal(r.contextEdits,1);assert.equal(r.compactions,1);
});
