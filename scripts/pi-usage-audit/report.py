#!/usr/bin/env python3
"""Run audit.py with the same CLI, add a readable session table and diagnostics."""
import json, re, runpy
from collections import Counter, defaultdict
from pathlib import Path

q=runpy.run_path(str(Path(__file__).with_name('audit.py')))
globals().update({k:q[k] for k in ('a','end','start','turns','results','models','sessions','samples','table','shape','block','stamp','counts','ranked')})
byfile=defaultdict(list)
for t in turns:byfile[t['file']].append(t)
valid_context=[]; per_context={}; raw_max=[]; cheap=[]; top_detail=[]; result_by=defaultdict(list)
for r in results:result_by[(r['file'],r['turn'])].append(r)
sol='openai-codex/gpt-6.2-sol'; terra='openai-codex/gpt-6.1-terra'; buckets=('input','output','cacheRead','cacheWrite')
rates={m:{k:z.get('cost_'+k,0)/z[k] if z[k] else 0 for k in buckets} for m,z in models.items()}
# Use only successful, same-model neighboring responses; an errored/zero-usage
# response does not mean that the next request actually added its whole prefix.
for file,ts in byfile.items():
    prev=None; jumps=[]
    for t in ts:
        if t['stop'] in ('error','aborted') or not t['context']:continue
        if prev and prev['provider_model']==t['provider_model']:
            delta=t['context']-prev['context']
            if delta>=25000 and delta>=.25*prev['context']:
                row=dict(file=file,id=t['id'],previous=prev['turn'],turn=t['turn'],model=t['provider_model'],before=prev['context'],after=t['context'],delta=delta)
                jumps.append(row);valid_context.append(row)
        prev=t
    per_context[file]=(len(jumps),max((j['delta'] for j in jumps),default=0))
    for t in ts:
        if t['delta'] is not None and t['delta']>=25000:raw_max.append(t)

getmax=ranked(turns,'totalTokens',10)
need={(t['file'],t['entry']):t for t in getmax}
paid={x['file'] for x in sessions if sol in x['model_cost']}
for name in {k[0] for k in need}|paid:
    for line in a.sessions.joinpath(name).open('rb'):
        try:x=json.loads(line); s=stamp(x)
        except (ValueError,KeyError,AttributeError,TypeError):continue
        if not start<=s<end:continue
        m=x.get('message') or {}
        if m.get('role')!='assistant':continue
        blocks=[b for b in m.get('content',[]) if isinstance(b,dict) and b.get('type')=='toolCall']
        descriptors=[b['name']+': '+shape(b['name'],b.get('arguments') or {}) for b in blocks]
        if (name,x.get('id')) in need:
            t=need[(name,x['id'])]; rr=result_by[(name,t['turn'])]
            top_detail.append(dict(t,descriptors=descriptors,result_chars=sum(r['chars'] for r in rr),failed=sum(r['error'] for r in rr)))
        if terra not in rates:continue  # No observed reference rates for the optional estimate.
        if m.get('provider','')+'/'+m.get('model','')!=sol or m.get('stopReason')!='toolUse' or not blocks or block(m,'text','text'):continue
        if not all(b['name']=='piread' or (b['name']=='superbash' and d.split(': ',1)[1].startswith(('search','git diff'))) for b,d in zip(blocks,descriptors)):continue
        u=m.get('usage',{}); old=u.get('cost',{}).get('total',0)
        if not old:continue
        new=sum(u[k]*rates[terra][k] for k in buckets)
        cheap.append(dict(file=name,entry=x.get('id'),original=old,alternate=new,tokens=u['totalTokens'],descriptors=descriptors))

lookup={(t['file'],t['entry']):t for t in turns}
read_oversize=samples.get('large_unranged_read',[]); shell=samples.get('verbose_candidate',[])
cache_high=[t for t in turns if t['context']>=100000 and t['cacheRead']>=20000]
priced_high=[t for t in cache_high if t['cost']>0 and rates[t['provider_model']]['cacheRead']>0]
venue=Counter(t['provider_model'] for t in cache_high)
miss=samples.get('low_cache',[])
diagnostics=dict(
    low_cache_context=sum(t['context'] for t in miss),low_cache_input=sum(t['input'] for t in miss),
    actual_jumps=len(valid_context),actual_jump_sessions=len({r['file'] for r in valid_context}),
    max_all_logged_jump=max(raw_max,key=lambda t:t['delta']) if raw_max else None,
    max_good_jumps=ranked(valid_context,'delta',8),
    long=[dict(id=s['id'],turns=s.get('turns',0),duration_sec=s['duration_sec'],peak=s['peak_context'],cost=s.get('cost_total',0)) for s in sorted(sessions,key=lambda s:s['duration_sec'],reverse=True)[:8]],
    high_context_cache_eligible=len(cache_high),high_context_models=dict(venue),high_context_priced=len(priced_high),
    trim_context_20k_tokens=20000*len(cache_high),trim_context_20k_cost=20000*sum(rates[t['provider_model']]['cacheRead'] for t in priced_high),
    large_read_cap_1000_chars=sum(t['chars']-1000 for t in read_oversize),
    verbose_candidate_cap_1000_chars=sum(t['chars']-1000 for t in shell),
    cheap_readonly_turns=len(cheap),cheap_readonly_sessions=len({t['file'] for t in cheap}),
    cheap_readonly_tokens=sum(t['tokens'] for t in cheap),cheap_readonly_old=sum(t['original'] for t in cheap),cheap_readonly_new=sum(t['alternate'] for t in cheap),
    cheap_examples=[dict(lookup[(t['file'],t['entry'])],descriptors=t['descriptors'],alternate=t['alternate']) for t in sorted(cheap,key=lambda t:t['original']-t['alternate'],reverse=True)[:5]],
    reasoning_output_conflicts=sum(t['reasoning']>t['output'] for t in turns),
    failed_only_turn_examples=[dict(t,failed_tools=[dict(tool=r['tool'],args=r['args'],chars=r['chars']) for r in result_by[(t['file'],t['turn'])]]) for t in ranked(samples.get('thinking_on_all_failed_tools',[]),'reasoning',5)])
table('diagnostics',[diagnostics]);table('top-turn-details',ranked(top_detail,'totalTokens',10));table('context-jumps-filtered',ranked(valid_context,'delta',len(valid_context)))

def fmt(x):return f'{x:,}'
def elapsed(x):
    m,s=divmod(round(x),60); h,m=divmod(m,60);return f'{h}:{m:02}:{s:02}'
with (a.out/'session-table.md').open('w') as f:
    print('# Sessions, sorted by recorded assistant totalTokens',file=f)
    print('R = recorded usage; E = estimated or computed from log metadata. Turn numbers elsewhere are one-based assistant indices in each file, including any pre-window turns. Span is header start to last in-window entry; it includes idle time. Cache is computed from recorded usage. Missing rates are shown as a dash. Each session link points to its source file; opening it exposes the raw log.',file=f)
    print(f'\nWindow: `{start.isoformat()}` to `{end.isoformat()}` (exclusive end).',file=f)
    print('\n| Session ID / file (E) | Project (metadata) | Start (log) | Span (E) | Turns (E) | Calls (E) | Tokens (R) | Cost (R) | Cache (E) | Peak ctx (E) | Sharp jumps (E) |',file=f)
    print('|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|',file=f)
    for s in ranked(sessions,'totalTokens',len(sessions)):
        path=a.sessions.joinpath(s['file']).resolve().as_uri(); rate='—' if s['cache_eff'] is None else f"{s['cache_eff']:.2%}"
        print(f"| [{s['id']}]({path}) | `{s['project']}` | `{s['start']}` | {elapsed(s['duration_sec'])} | {s.get('turns',0)} | {s['tools']} | {fmt(s.get('totalTokens',0))} | {s.get('cost_total',0):.6f} | {rate} | {fmt(s['peak_context'])} | {per_context.get(s['file'],(0,0))[0]} |",file=f)
