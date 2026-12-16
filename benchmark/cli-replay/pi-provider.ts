import { writeFileSync } from 'node:fs';
import { createAssistantMessageEventStream } from '@earendil-works/pi-ai';
import type { AssistantMessage, TextContent, ToolCall } from '@earendil-works/pi-ai';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

const tools=['piread','piedit','pibash'];
const modelName='fixture-tool-replay';
const script={
  'bugfix/t1':{ path:'src/paging.js', edits:[
    { oldText:'Math.floor(total / pageSize)', newText:'Math.ceil(total / pageSize)' },
    { oldText:'page * pageSize + 1', newText:'page * pageSize' },
  ] },
  'bugfix/t2':{ path:'src/search.js', edits:[
    { oldText:'hay.indexOf(needle) > 0', newText:'hay.indexOf(needle) !== -1' },
    { oldText:'s.slice(-suffix.length) === suffix && s.length > suffix.length', newText:'s.slice(-suffix.length) === suffix' },
  ] },
} as const;

export default function fixtureProvider(pi: ExtensionAPI) {
  const id=process.env.PI_CLI_REPLAY_TASK as keyof typeof script;
  if(!Object.hasOwn(script,id))throw new Error('Expected an approved synthetic bugfix task');
  const task=script[id];
  const cost={input:0,output:0,cacheRead:0,cacheWrite:0,total:0};
  pi.on('tool_call',event=>{
    if(event.toolName==='pibash'&&event.input.command==='node --test')return;
    if((event.toolName==='piread'||event.toolName==='piedit')&&event.input.path===task.path)return;
    return {block:true,reason:'Only the exact synthetic source and node --test are in scope.'};
  });
  pi.registerProvider(modelName,{
    api:'cli-replay-json',
    baseUrl:'http://127.0.0.1:1',
    apiKey:'local-script-only',
    models:[{id:modelName,name:'CLI fixture replay',input:['text'],contextWindow:32_000,maxTokens:100,reasoning:false,cost}],
    streamSimple(model,{messages}){
      const results=messages.slice(messages.findLastIndex(m=>m.role==='user')+1).filter(m=>m.role==='toolResult');
      if(results.some((result,i)=>result.isError||result.toolName!==tools[i]))throw new Error('Replay tool order or result failed');
      const i=results.length;
      if(i===tools.length){
        const report=process.env.PI_CLI_REPLAY_REPORT;
        if(!report)throw new Error('Replay needs a temporary result path');
        writeFileSync(report,JSON.stringify(results.map(result=>({
          tool:result.toolName,
          bytes:Buffer.byteLength(result.content.filter(block=>block.type==='text').map(block=>block.text).join('\n')),
        }))));
      }
      const args:ToolCall['arguments'][]=[
        {path:task.path},
        {path:task.path,edits:task.edits},
        {command:'node --test'},
      ];
      const content:TextContent|ToolCall=i<tools.length
        ? {type:'toolCall',id:`fixture-${i}`,name:tools[i],arguments:args[i]}
        : {type:'text',text:'Synthetic tool sequence complete.'};
      const stopReason=content.type==='toolCall'?'toolUse':'stop';
      const message:AssistantMessage={role:'assistant',content:[content],stopReason,provider:model.provider,
        model:model.id,api:model.api,timestamp:Date.now(),usage:{input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0,cost}};
      const stream=createAssistantMessageEventStream();
      stream.push({type:'start',partial:{...message,content:[]}});
      if(content.type==='toolCall'){
        stream.push({type:'toolcall_start',contentIndex:0,partial:message});
        stream.push({type:'toolcall_end',contentIndex:0,toolCall:content,partial:message});
      }else{
        stream.push({type:'text_start',contentIndex:0,partial:message});
        stream.push({type:'text_end',contentIndex:0,content:content.text,partial:message});
      }
      stream.push({type:'done',reason:stopReason,message});stream.end();
      return stream;
    },
  });
}
