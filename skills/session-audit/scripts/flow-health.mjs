#!/usr/bin/env node
/** Read-only flow indicators, not a replay of the provider's actual context. */
import { parseSessionFile, tsMs } from './parser.mjs';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';

export function lastRecordedBranch(entries) {
  const nodes = entries.filter(e => typeof e?.id === 'string' && Object.hasOwn(e, 'parentId'));
  if (!nodes.length || new Set(nodes.map(e => e.id)).size !== nodes.length) return null;
  const byId = new Map(nodes.map(e => [e.id, e]));
  const branch = [], seen = new Set();
  let node = nodes.at(-1);
  while (node) {
    if (seen.has(node.id)) return null;
    seen.add(node.id); branch.push(node);
    if (node.parentId === null) return branch.reverse();
    node = byId.get(node.parentId);
  }
  return null;
}

function textBytes(content) {
  if (typeof content === 'string') return Buffer.byteLength(content);
  if (!Array.isArray(content)) return 0;
  return content.reduce((sum, b) => sum + (b?.type === 'text' && typeof b.text === 'string' ? Buffer.byteLength(b.text) : 0), 0);
}
const isSkill = m => typeof m.content === 'string' ? /^<skill\s+name="/.test(m.content)
  : Array.isArray(m.content) && /^<skill\s+name="/.test(m.content[0]?.text ?? '');
const isUser = m => m?.role === 'user' && !isSkill(m) && m.source !== 'extension';

export function flowHealth(entries, { since = -Infinity, largeBytes = 16 * 1024 } = {}) {
  const branch = lastRecordedBranch(entries);
  if (!branch) return { branch: 'unknown', reason: 'missing, duplicate or cyclic parent chain' };
  const out = { branch: 'last-recorded-leaf', branchEntries: branch.length, allLinkedEntries: entries.filter(e => typeof e.id === 'string' && Object.hasOwn(e,'parentId')).length,
    model: { responses: 0, toolTurns: 0, singleToolTurns: 0, calls: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, peakContext: 0, over100k: 0 },
    shell: { calls: 0, compoundCandidates: 0, results: 0, spillResults: 0, recoveryMentions: 0, errors: 0 },
    loggedContent: {}, stateOnlyEntries: 0, contextEdits: 0, compactions: 0 };
  const seenResponses = new Set(), seenCalls = new Set(), seenResults = new Set(), activeSpills = new Set();
  function add(kind, content) {
    const bytes = textBytes(content);
    const group = out.loggedContent[kind] ??= { messages: 0, bytes: 0, large: 0, maxBytes: 0 };
    group.messages++; group.bytes += bytes; group.large += Number(bytes > largeBytes); group.maxBytes = Math.max(group.maxBytes, bytes);
  }
  for (const e of branch) {
    const m = e.message ?? {}, t = tsMs(m.timestamp ?? e.timestamp);
    if (!Number.isFinite(t) || t < since) continue;
    if (e.type === 'custom') { out.stateOnlyEntries++; continue; }
    if (e.type === 'context_edit') { out.contextEdits++; continue; }
    if (e.type === 'compaction') { out.compactions++; add('compaction_summary', e.summary); continue; }
    if (e.type === 'custom_message') { add('extension_custom_message', e.content); continue; }
    if (e.type !== 'message') continue;
    if (m.role === 'user') {
      if (isUser(m)) activeSpills.clear();
      add(isSkill(m) ? 'extension_skill' : m.source === 'extension' ? 'extension_user' : m.source === 'interactive' ? 'interactive_user' : 'unknown_user_origin', m.content);
    } else if (m.role === 'system') {
      add('system_message_content', m.content);
      // Section deltas are not the full system prompt.
      if (m.sections && typeof m.sections === 'object') add('system_section_delta', Object.values(m.sections).filter(x=>typeof x==='string').join(''));
    } else if (m.role === 'toolResult') {
      if (m.toolCallId && seenResults.has(m.toolCallId)) continue;
      if (m.toolCallId) seenResults.add(m.toolCallId);
      add('tool_result', m.content);
      if (m.toolName !== 'superbash') continue;
      out.shell.results++; out.shell.errors += Number(m.isError === true);
      const spill = m.details?.fullOutputPath;
      if (typeof spill === 'string' && spill) { out.shell.spillResults++; activeSpills.add(basename(spill)); }
    } else if (m.role === 'assistant') {
      if (m.responseId && seenResponses.has(m.responseId)) continue;
      if (m.responseId) seenResponses.add(m.responseId);
      const calls = (Array.isArray(m.content) ? m.content : []).filter(b=>b?.type === 'toolCall' && (!b.id || !seenCalls.has(b.id)));
      const u=m.usage??{}, c=out.model;
      c.responses++; c.toolTurns += Number(calls.length>0); c.singleToolTurns+=Number(calls.length===1); c.calls+=calls.length;
      for(const key of ['input','cacheRead','cacheWrite','output']) c[key]+=Number.isFinite(u[key])?u[key]:0;
      const context=(u.input??0)+(u.cacheRead??0)+(u.cacheWrite??0);
      c.peakContext=Math.max(c.peakContext,context); c.over100k+=Number(context>=100000);
      for(const b of calls){
        if(b.id)seenCalls.add(b.id);
        if(b.name!=='superbash')continue;
        out.shell.calls++;
        const cmd=b.arguments?.command;
        if(typeof cmd!=='string')continue;
        // Lexical indicator only: shell quoting/pipelines may contain these separators.
        out.shell.compoundCandidates+=Number(/[\n;]|&&|\|\|/.test(cmd));
        // A path mention is not proof of a successful read or an avoidable call.
        for(const name of activeSpills){
          const suffix=name.match(/\d{16,}\.log$/)?.[0];
          if(cmd.includes(name)||(suffix&&cmd.includes(suffix))){out.shell.recoveryMentions++;break;}
        }
      }
    }
  }
  return out;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);let since=-Infinity;
  if(args[0]==='--since'){since=Date.parse(args[1]);if(!Number.isFinite(since))throw Error('Invalid --since timestamp');args.splice(0,2);}
  if(!args.length) throw Error('Usage: flow-health.mjs [--since ISO] SESSION.jsonl ...');
  // No raw commands, messages, file paths or credentials are printed.
  console.log(JSON.stringify(args.map(p=>flowHealth(parseSessionFile(p),{since})),null,2));
}
