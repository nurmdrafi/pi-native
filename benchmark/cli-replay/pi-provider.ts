import { writeFileSync } from 'node:fs';
import { createAssistantMessageEventStream } from '@earendil-works/pi-ai';
import type { AssistantMessage, TextContent, ToolCall } from '@earendil-works/pi-ai';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { replayTasks } from './fixtures.mjs';

const tools=['superbash','superbash','superbash'];
const modelName='fixture-tool-replay';
export default function fixtureProvider(pi: ExtensionAPI) {
  const id=process.env.PI_CLI_REPLAY_TASK as keyof typeof replayTasks;
  if(!Object.hasOwn(replayTasks,id))throw new Error('Expected an approved synthetic bugfix task');
  const task=replayTasks[id];
  const quote = (value: string) => "'" + value.replaceAll("'", "'\"'\"'") + "'";
  // The permission-gate's standalone bounded read shape remains enabled.
  if (!/^src\/[a-z]+\.js$/.test(task.path)) throw new Error("Expected a literal fixture path");
  const read = `head -n 80 ${task.path}`;
  // Only frozen synthetic fixture paths and edits are accepted below.
  const edit = 'const fs=require("node:fs");const [path,changes]=process.argv.slice(1);'
    + 'let source=fs.readFileSync(path,"utf8");for(const {oldText,newText} of JSON.parse(changes)){'
    + 'if(source.split(oldText).length!==2)throw Error("Expected exactly one matching anchor");'
    + 'source=source.replace(oldText,()=>newText);}fs.writeFileSync(path,source);';
  const commands=[read,`node --input-type=commonjs -e ${quote(edit)} ${quote(task.path)} ${quote(JSON.stringify(task.edits))}`,'node --test'];
  const arrivals:number[]=[];
  const cost={input:0,output:0,cacheRead:0,cacheWrite:0,total:0};
  pi.on('tool_call',event=>{
    if(event.toolName==='superbash'&&commands.some(command=>command===event.input.command))return;
    return {block:true,reason:'Only the exact synthetic source and node --test are in scope.'};
  });
  pi.registerProvider(modelName,{
    api:'cli-replay-json',
    baseUrl:'http://127.0.0.1:1',
    apiKey:'local-script-only',
    models:[{id:modelName,name:'CLI fixture replay',input:['text'],contextWindow:32_000,maxTokens:100,reasoning:false,cost}],
    streamSimple(model,{messages}){
      arrivals.push(performance.timeOrigin+performance.now());
      const results=messages.slice(messages.findLastIndex(m=>m.role==='user')+1).filter(m=>m.role==='toolResult');
      if(results.some((result,i)=>result.isError||result.toolName!==tools[i]))throw new Error('Replay tool order or result failed');
      const i=results.length;
      if(i===tools.length){
        const report=process.env.PI_CLI_REPLAY_REPORT;
        if(!report)throw new Error('Replay needs a temporary result path');
        writeFileSync(report,JSON.stringify({arrivals,toolText:results.map(result=>({
          tool:result.toolName,
          bytes:Buffer.byteLength(result.content.filter(block=>block.type==='text').map(block=>block.text).join('\n')),
        }))}));
      }
      const args:ToolCall['arguments'][]=commands.map(command=>({command}));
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
