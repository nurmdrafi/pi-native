#!/usr/bin/env python3
import argparse, hashlib, json, math, re, sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from statistics import mean
from subagent_audit import SubagentAudit
from search_recovery import SearchRecovery, SuperbashRecovery
from shell_audit import TOOLS as SHELL_TOOLS, ShellAudit, shell_shape

ap = argparse.ArgumentParser()
DEFAULT_SESSIONS = Path.home()/'.pi/agent/sessions'
ap.add_argument('--sessions', type=Path)
ap.add_argument('--import-cohort', choices=('imported', 'unlisted'), help='Filter using the local Linux import inventory (aggregate mode only)')
ap.add_argument('--start', help='Inclusive start, ISO 8601 with offset (aggregate mode only)')
ap.add_argument('--end', required=True, help='Exclusive end, ISO 8601 with offset')
ap.add_argument('--fresh-only', action='store_true', help='Include only sessions whose header timestamp is inside the window')
dest = ap.add_mutually_exclusive_group(required=True)
dest.add_argument('--out', type=Path, help='New private output directory outside this repo and the session tree')
dest.add_argument('--summary-json', action='store_true', help='Print only allowlisted aggregate counts to stdout; write no files')
a = ap.parse_args()
try:
    end = datetime.fromisoformat(a.end.replace('Z','+00:00'))
except ValueError as exc:
    ap.error(str(exc))
if end.tzinfo is None: ap.error('--end requires a timezone')
start = end - timedelta(days=7)
if a.start is not None:
    if not a.summary_json: ap.error('--start requires --summary-json')
    try:
        explicit_start = datetime.fromisoformat(a.start.replace('Z','+00:00'))
    except ValueError as exc:
        ap.error(str(exc))
    if explicit_start.tzinfo is None: ap.error('--start requires a timezone')
    start = explicit_start.astimezone(end.tzinfo)
    if start >= end: ap.error('--start must be before --end')
if a.import_cohort and (a.sessions is not None or not a.summary_json):
    ap.error('--import-cohort requires aggregate output from the default sessions directory')
if a.sessions is None:
    a.sessions = DEFAULT_SESSIONS
if not a.sessions.is_dir(): ap.error('session directory does not exist')

import_paths = set()
if a.import_cohort:
    manifest = DEFAULT_SESSIONS.parent/'.cache/linux-import-session-paths.json'
    try:
        if manifest.is_symlink() or not manifest.is_file():
            raise ValueError()
        with manifest.open('rb') as file:
            raw = file.read(2 * 1024 * 1024 + 1)
        if len(raw) > 2 * 1024 * 1024:
            raise ValueError()
        inventory = json.loads(raw)
        if not isinstance(inventory, dict) or inventory.get('source') != 'linux-backup':
            raise ValueError()
        entries = inventory.get('sessionPaths')
        if not isinstance(entries, list) or not entries:
            raise ValueError()
        for entry in entries:
            if (not isinstance(entry, str) or not entry.endswith('.jsonl') or '\\x00' in entry or
                    any(part in ('', '.', '..') for part in entry.split('/'))):
                raise ValueError()
            import_paths.add(entry)
    except (OSError, ValueError):
        ap.error('Linux import inventory is missing or invalid')

if a.out is not None:
    output = a.out.resolve()
    repo = Path(__file__).resolve().parents[2]
    if output.is_relative_to(a.sessions.resolve()) or output.is_relative_to(repo):
        ap.error('output must be outside this repo and the session tree')
    a.out.mkdir(parents=True, exist_ok=False)
fields = ['input','output','cacheRead','cacheWrite','totalTokens','reasoning']
counts=Counter(); schema=defaultdict(lambda:[set(),set()]); usage_shapes=Counter()
all_usage=Counter(); days=defaultdict(Counter); models=defaultdict(Counter); projects=defaultdict(Counter)
day_sessions=defaultdict(set); model_sessions=defaultdict(set); project_sessions=defaultdict(set)
sessions=[]; turns=[]; results=[]; total_tools=defaultdict(Counter); waste=defaultdict(Counter)
compacts=[]; ids=set(); responses=Counter(); entry_ids=Counter(); patterns=defaultdict(set); samples=defaultdict(list)
rank_context=[]; unique_compact=Counter()

browser_actions = {
    '__inspect__', '__find__', '__probe__', '__network__', '__region__', '__wait__', '__list__', 'list_pages', 'new_page', 'navigate_page', 'select_page', 'close_page',
    'take_snapshot', 'take_screenshot', 'wait_for', 'evaluate_script', 'get_css_styles',
    'list_console_messages', 'get_console_message', 'list_network_requests', 'get_network_request',
    'click', 'drag', 'fill', 'fill_form', 'hover', 'press_key', 'type_text',
    'emulate', 'resize_page', 'handle_dialog', 'lighthouse_audit',
}
browser_totals = defaultdict(Counter)
browser_clicks = Counter()
browser_followups = Counter()
subagents = SubagentAudit()
shell = ShellAudit()
search_recovery = SearchRecovery()
superbash_recovery = SuperbashRecovery()

def stamp(x):
    s=datetime.fromisoformat(x['timestamp'].replace('Z','+00:00'))
    if s.tzinfo is None: raise ValueError('naive timestamp')
    return s.astimezone(end.tzinfo)
def cost_metadata(u):
    cost = u.get('cost')
    return cost if isinstance(cost, dict) else {}
def finite_number(v):
    return type(v) is int or (type(v) is float and math.isfinite(v))
def usage_numbers(u):
    return {k: u[k] for k in fields if finite_number(u.get(k))}
def add(c,numbers,cost):
    c.update(numbers)
    for k in ('input','output','cacheRead','cacheWrite','total'):
        v=cost.get(k)
        if finite_number(v): c['cost_'+k]+=v
    c['turns']+=1
    c['provider_cost']+=cost.get('totalFromProvider') is True
    c['nonzero_cost']+=finite_number(cost.get('total')) and bool(cost['total'])
    c['token_mismatch']+=all(k in numbers for k in fields[:5]) and sum(numbers[k] for k in fields[:4])!=numbers['totalTokens']
def efficiency(c):
    d=sum(c.get(k,0) for k in ('input','cacheRead','cacheWrite'))
    return c.get('cacheRead',0)/d if d else None
def block(m,k,field):
    p=m.get('content',[])
    if isinstance(p,str): return p if k=='text' else ''
    return '\n'.join(b[field] for b in p if isinstance(b,dict) and b.get('type')==k and isinstance(b.get(field),str))
def shape(tool,args):
    if a.summary_json and tool == 'browser':
        action = args.get('tool')
        return action if isinstance(action, str) and action in browser_actions else 'other'
    if tool=='superbash' or (a.summary_json and tool=='bash'):
        return shell_shape(args.get('command'))
    if tool in ('piread','read'):
        return 'literal hits' if args.get('hits') else ('line window' if args.get('offset') or args.get('limit') else 'no range')
    if tool=='piedit': return str(len(args.get('edits') or []))+' replacement(s)'
    return 'arguments: '+','.join(sorted(args))

def path_key(tool,args):
    p=args.get('path')
    return str(p) if tool in ('piread','read') and p else None

def mark(name,row):
    w=waste[name]; w['count']+=1; w['chars']+=row.get('chars',0); w['output']+=row.get('output',0); w['reasoning']+=row.get('reasoning',0); w['cost']+=row.get('cost',0)
    if not a.summary_json:
        patterns[name].add(row['file']); samples[name].append(row)

for f in sorted(a.sessions.rglob('*.jsonl')):
    if f.is_symlink() or not f.is_file():
        continue
    counts['files']+=1
    file=f.relative_to(a.sessions).as_posix()
    if a.import_cohort and ((file in import_paths) != (a.import_cohort == 'imported')):
        continue
    header={}; selected=[]; calls={}; assistant_n=0; last_earlier=None
    for line_no,line in enumerate(f.open('rb'),1):
        try:
            x=json.loads(line)
            if not isinstance(x,dict): raise ValueError('not an object')
        except (ValueError,UnicodeError):
            counts['malformed']+=1; continue
        try: ts=stamp(x)
        except (ValueError,TypeError,KeyError,AttributeError):
            counts['timestamp_invalid']+=1; continue
        typ=x.get('type'); m=x.get('message') or {}
        if typ=='session' and not header: header=x
        if ts>=end: continue
        inside=ts>=start
        if isinstance(m,dict) and m.get('role')=='assistant':
            assistant_n+=1
            for b in m.get('content',[]):
                if isinstance(b,dict) and b.get('type')=='toolCall':
                    args=b.get('arguments') or {}
                    if not isinstance(args,dict): args={}
                    tool=b.get('name','?'); label=shape(tool,args)
                    calls[b.get('id')]=(assistant_n,tool,label,path_key(tool,args),hashlib.sha256(json.dumps(args,sort_keys=True).encode()).hexdigest(),inside)
            if not inside and 'usage' in m: last_earlier=m['usage']
        if inside: selected.append((ts,x,assistant_n,line_no))
    if not selected: continue
    fresh=bool(header and start<=stamp(header)<end)
    counts['active_fresh' if fresh else 'active_not_fresh']+=1
    if a.fresh_only and not fresh:
        counts['excluded_by_fresh_filter']+=1
        continue
    counts['included']+=1
    sid=header.get('id',f.stem); ids.add(sid); project=header.get('cwd','[unknown]'); begin=stamp(header) if header else min(z[0] for z in selected); short=sid[-12:]
    last_seen=max(z[0] for z in selected)
    s=Counter(); local_tools=Counter(); local_result=Counter(); local_models=Counter(); local_turns=[]; local_comp=[]; local_results=[]; read_seen=set(); same_path=set(); failed={}; prior_context=None; peak=0; jump=0; nbig=0; njump=0; prev_call=None; run=[]; local_active=defaultdict(set); ranges=[]; assistant_by_id={}
    browser_calls = {}
    shell_modes = {}
    subagents.new_session()
    search_recovery.reset()
    superbash_recovery.new_session()
    pending_clicks = {}
    for ts,x,index,line_no in selected:
        m=x.get('message') or {}; r=m.get('role'); typ=x.get('type'); sk=(typ,r); schema[sk][0].update(x);schema[sk][1].update(m)
        counts['entries']+=1
        d=(ts-start)//timedelta(days=1); day_sessions[d].add(file); day=days[d]
        if r=='user':
            s['user_messages']+=1; day['user_messages']+=1
            browser_followups['unobserved'] += len(pending_clicks)
            pending_clicks.clear()
        if a.summary_json:
            subagents.observe(ts, m)
            search_recovery.observe(ts, m)
            superbash_recovery.observe(ts, m)
        if a.summary_json and r=='assistant':
            batch = defaultdict(list)
            for b in m.get('content',[]):
                if not isinstance(b,dict) or b.get('type')!='toolCall':
                    continue
                args = b.get('arguments')
                if b.get('name') in SHELL_TOOLS:
                    command = args.get('command') if isinstance(args,dict) else None
                    mode = shell.call(shell_shape(command), command)
                    if mode and isinstance(b.get("id"), str):
                        shell_modes[b["id"]] = mode
                if b.get('name')!='browser':
                    continue
                if not isinstance(args,dict) or not isinstance(args.get('args'),dict):
                    continue
                params = args['args']
                page = params.get('pageId')
                action = shape('browser', args)
                if action=='click' and isinstance(b.get('id'),str):
                    browser_calls[b['id']] = (page, params.get('includeSnapshot') is True)
                if type(page) is int and page > 0:
                    batch[page].append(action)
            for page, actions in batch.items():
                if pending_clicks.pop(page, None):
                    browser_followups[actions[0] if len(actions)==1 else 'mixedBatch'] += 1
        if typ=='compaction':
            row=dict(file=file,id=sid,project=project,turn=index,timestamp=ts.isoformat(),before=x.get('tokensBefore'),usage=x.get('usage',{}),parent=x.get('parentId'),entry=x.get('id'))
            compacts.append(row); local_comp.append(row)
            if isinstance(row['usage'],dict) and row['usage']:
                add(unique_compact,usage_numbers(row['usage']),cost_metadata(row['usage']))
        if r=='assistant':
            counts['assistant']+=1
            u=m.get('usage')
            if not isinstance(u,dict): counts['missing_usage']+=1; continue
            cost=cost_metadata(u)
            usage_shapes[(tuple(sorted(u)),tuple(sorted(cost)))]+=1
            numbers=usage_numbers(u)
            total_cost=cost.get('total')
            if not finite_number(total_cost): total_cost=0
            api=m.get('provider','?')+'/'+m.get('model','?'); model_sessions[api].add(file);project_sessions[project].add(file)
            for c in (s,all_usage,day,models[api],projects[project]): add(c,numbers,cost)
            local_models[api]+=total_cost; local_active[api].add(index)
            if m.get('responseId'): responses[(api,m['responseId'])]+=1
            if x.get('id'):entry_ids[(sid,x['id'])]+=1
            ctx=numbers.get('input',0)+numbers.get('cacheRead',0); delta=ctx-prior_context if prior_context is not None else None
            blocks=[b for b in m.get('content',[]) if isinstance(b,dict) and b.get('type')=='toolCall']; names=Counter(b.get('name','?') for b in blocks)
            msgsummary='calls '+', '.join(f'{k} x{v}' for k,v in names.items()) if names else ('assistant text reply' if block(m,'text','text') else 'no textual reply')
            stop=m.get('stopReason'); thinking_chars=len(block(m,'thinking','thinking'))
            if stop in ('error','aborted'): msgsummary=stop+'; '+msgsummary
            row=dict(file=file,id=sid,project=project,turn=index,entry=x.get('id'),timestamp=ts.isoformat(),provider_model=api,summary=msgsummary,context=ctx,delta=delta,think_chars=thinking_chars,stop=stop,cost=total_cost,**{k:numbers.get(k,0) for k in fields})
            if not a.summary_json: turns.append(row)
            local_turns.append(row);assistant_by_id[index]=row
            if prior_context is None: s['first_context']=ctx
            if ctx>peak: peak=ctx;s['peak_turn']=index
            if delta is not None and delta>=25000 and delta>=.25*prior_context:
                njump+=1
                if delta>jump: jump=delta;s['jump_turn']=index
                mark('context_jump',row)
            nbig+=ctx>=100000
            prior_context=ctx
            if ctx>=10000 and (efficiency(numbers) or 0)<.10: mark('low_cache',row)
            if numbers.get('cacheWrite',0)>=10000: mark('cache_write_spike',row)
            if thinking_chars or row['reasoning']:
                mark('thinking_present',row)
                if stop in ('error','aborted'): mark('thinking_on_error_or_abort',row)
            if stop in ('error','aborted'): mark('assistant_error_or_abort',row)
            for b in blocks:
                tool=b.get('name','?'); c=calls.get(b.get('id'))
                local_tools[tool]+=1;total_tools[tool]['calls']+=1
                browser_stat = browser_totals[c[2] if c else 'unmatched'] if a.summary_json and tool == 'browser' else None
                if browser_stat is not None: browser_stat['calls']+=1
                if c and c[4] in failed:
                    p=failed.pop(c[4]); mark('exact_retry_after_error',dict(p,retry_turn=index));s['retries']+=1
                    total_tools[tool]['retriesAfterError']+=1
                    if a.summary_json and tool in SHELL_TOOLS: shell.retry(c[2])
                    if browser_stat is not None: browser_stat['retriesAfterError']+=1
                    if run and run[-1]['digest']==c[4]:run.append(dict(p,retry_turn=index))
                    else: run=[dict(p,retry_turn=index)]
                    if len(run)==2: mark('retry_loop_2plus',dict(p,retry_turn=index))
        if r=='toolResult':
            tool=m.get('toolName','?'); c=calls.get(m.get('toolCallId')); ix,_,label,path,digest,within=c or (None,None,'unmatched',None,None,False)
            text=block(m,'text','text'); chars=len(text); images=sum(b.get('type')=='image' for b in m.get('content',[]) if isinstance(b,dict)); error=m.get('isError') is True
            # Payload text only; no details/base64/full contents recorded in report.
            clipped=bool(re.search(r'\[\.\.\. omitted|output (?:was )?truncated|\[showing lines|full output (?:at|in|saved|written|available)|\bH1\s+truncat',text,re.I))
            if tool == 'browser':
                details = m.get('details')
                clipped = (isinstance(details,dict) and details.get('truncated') is True) or bool(
                    re.search(r'^\[truncated to \d+ lines / \d+ KB; full output: [^\r\n]+\]\r?$',text,re.M))
                attrs = browser_calls.pop(m.get('toolCallId'), None) if a.summary_json else None
                if attrs is not None and not error:
                    page, inline = attrs
                    browser_clicks.update(successful=1, inlineSnapshot=int(inline), inlineSnapshotClipped=int(inline and clipped))
                    if type(page) is int and page > 0:
                        if page in pending_clicks: browser_followups['unobserved'] += 1
                        pending_clicks[page] = True
                    else:
                        browser_followups['unobserved'] += 1
            row=dict(file=file,id=sid,project=project,turn=ix,timestamp=ts.isoformat(),tool=tool,args=label,chars=chars,images=images,error=error,clipped=clipped,digest=digest)
            if not a.summary_json: results.append(row)
            local_results.append(row); local_result[tool]+=chars
            q=total_tools[tool];q['results']+=1;q['chars']+=chars;q['errors']+=error;q['images']+=images;q['clipped']+=clipped;q['cross_boundary']+=bool(c and not within);q['unmatched']+=not c
            if a.summary_json and tool in SHELL_TOOLS:
                shell.result(label if c and c[1] == tool else 'unmatched', text, error, clipped,
                             shell_modes.pop(m.get('toolCallId'), None) if c and c[1] == tool else None)
            if a.summary_json and tool == 'browser':
                action = label if c and c[1] == 'browser' else 'unmatched'
                browser_totals[action].update(results=1, chars=chars, bytes=len(text.encode('utf-8', errors='replace')), errors=error, images=images, clipped=clipped)
            if error:
                mark('tool_error',row)
                if digest: failed[digest]=row
            if clipped: mark('result_clipping_marker',row)
            if not error and path:
                # Require identical visible text for the stronger repeat metric.
                key=(path,hashlib.sha256(text.encode()).hexdigest())
                if path in same_path: mark('read_path_revisit',row)
                if chars and key in read_seen: mark('read_identical_repeat',row)
                same_path.add(path);read_seen.add(key)
                if label=='no range' and not clipped and chars>=1500: mark('large_unranged_read',row)
            if chars>=1500 and tool=='superbash':
                mark('verbose_shell',row)
                if not clipped: mark('verbose_shell_no_marker',row)
                if label in ('search','test','build','install','git diff'):
                    mark('verbose_candidate',row)
                    if not clipped: mark('verbose_candidate_no_marker',row)
    for row in local_comp:
        prev=[t for t in local_turns if t['timestamp']<row['timestamp'] and t['context']>0]
        nxt=[t for t in local_turns if t['timestamp']>=row['timestamp'] and t['context']>0]
        row['previous']={k:prev[-1][k] for k in ('turn','context')} if prev else None
        row['next']={k:nxt[0][k] for k in ('turn','context')} if nxt else None
    wanted=defaultdict(list)
    for res in local_results:
        wanted[res['turn']].append(res)
    for t in local_turns:
        rr=wanted[t['turn']]
        if rr and all(z['error'] for z in rr) and (t['think_chars'] or t['reasoning']): mark('thinking_on_all_failed_tools',t)
    duration=(last_seen-begin).total_seconds()
    if duration>=6*3600 and s['turns']>=100:
        mark('long_session',dict(file=file,id=sid,turn=None,cost=s['cost_total'],output=s['output']))
    browser_followups['unobserved'] += len(pending_clicks)
    sessions.append(dict(file=file,id=sid,project=project,start=begin.isoformat(),last_in_window=last_seen.isoformat(),duration_sec=duration,in_window_span_sec=(last_seen-min(z[0] for z in selected)).total_seconds(),tools=sum(local_tools.values()),tool_mix=dict(local_tools),tool_result_chars=dict(local_result),results=len(local_results),model_cost=dict(local_models),cache_eff=efficiency(s),peak_context=peak,turns_ge_100k=nbig,sharp_jumps=njump,max_sharp_jump=jump,**s))

if a.summary_json:
    # Treat user-defined tool names as private input, just like project names
    # and arguments. Aggregate them into one fixed label.
    named_tools = {
        'piread', 'piedit', 'superbash', 'piwrite', 'pidx', 'read', 'edit', 'bash',
        'write', 'browser', 'subagent', 'subagent_message', 'subagent_control',
        'subagents_list',
    }
    tool_totals = defaultdict(Counter)
    for tool, stats in total_tools.items():
        tool_totals[tool if tool in named_tools else 'other'].update(stats)
    tool_fields = ('calls', 'results', 'errors', 'chars', 'images', 'clipped', 'retriesAfterError')
    waste_fields = (
        'large_unranged_read', 'verbose_candidate', 'exact_retry_after_error',
        'retry_loop_2plus', 'read_identical_repeat',
    )
    print(json.dumps({
        'schemaVersion': 1,
        'window': {'start': start.isoformat(), 'end': end.isoformat(), 'freshOnly': a.fresh_only},
        'sessions': len(sessions),
        'turns': all_usage['turns'],
        'turnsAtOrAbove100kContext': sum(row['turns_ge_100k'] for row in sessions),
        'usage': {key: all_usage[key] for key in fields},
        'tools': {tool: {key: stats[key] for key in tool_fields} for tool, stats in tool_totals.items()},
        'subagents': subagents.summary(),
        'shellOutput': shell.summary(),
        'searchRecovery': search_recovery.summary(),
        'superbashRecovery': superbash_recovery.summary(),
        'browserActions': {action: {key: stats[key] for key in (*tool_fields, 'bytes')} for action, stats in browser_totals.items()},
        'browserClickFollowups': {
            **{key: browser_clicks[key] for key in ('successful', 'inlineSnapshot', 'inlineSnapshotClipped')},
            'nextSameTab': dict(browser_followups),
        },
        'waste': {key: {metric: waste[key][metric] for metric in ('count', 'chars')} for key in waste_fields},
    }, sort_keys=True))
    sys.exit(0)

def table(name,rows):
    with (a.out/(name+'.jsonl')).open('w') as out:
        for r in rows:print(json.dumps(r,ensure_ascii=False),file=out)
def counts_row(c):return dict(c,cache_eff=efficiency(c))
def ranked(rows,key,n):return sorted(rows,key=lambda r:r.get(key,0),reverse=True)[:n]
counts['excluded']=counts['files']-counts['included'];counts['distinct_session_ids']=len(ids)
counts['duplicate_response_id_extra']=sum(v-1 for v in responses.values());counts['duplicate_entry_id_extra']=sum(v-1 for v in entry_ids.values())
weekly=counts_row(all_usage); weekly['with_compaction']=counts_row(all_usage+unique_compact)
weekly['compaction_usage']=dict(unique_compact); weekly['inventory']=dict(counts)
daily=[dict(day=i+1,start=(start+timedelta(days=i)).isoformat(),end=(start+timedelta(days=i+1)).isoformat(),sessions=len(day_sessions[i]),**counts_row(days[i])) for i in range(7)]
models_out=[dict(model=k,sessions=len(model_sessions[k]),**counts_row(c)) for k,c in models.items()]
projects_out=[dict(project=k,sessions=len(project_sessions[k]),**counts_row(c)) for k,c in projects.items()]
tools_out=[dict(tool=k,**v,mean_chars=v['chars']/v['results'] if v['results'] else None) for k,v in total_tools.items()]
waste_out=[dict(pattern=k,sessions=len(patterns[k]),**v) for k,v in waste.items()]
for name,rows in [('weekly',[weekly]),('daily',daily),('models',ranked(models_out,'totalTokens',len(models_out))),('projects',ranked(projects_out,'totalTokens',len(projects_out))),('sessions',ranked(sessions,'totalTokens',len(sessions))),('top-cost',ranked(sessions,'cost_total',5)),('top-turns',ranked(turns,'totalTokens',10)),('top-results',ranked(results,'chars',10)),('tools',ranked(tools_out,'chars',len(tools_out))),('waste',waste_out),('compactions',compacts),('context',[s for s in ranked(sessions,'peak_context',len(sessions)) if s['turns_ge_100k'] or s['sharp_jumps']])]:table(name,rows)
table('evidence',[dict(pattern=k,by_size=ranked(v,'chars',5),by_cost=ranked(v,'cost',5),by_reasoning=ranked(v,'reasoning',3),by_cache_write=ranked(v,'cacheWrite',3)) for k,v in samples.items()])
table('schema',[dict(type=k[0],role=k[1],entry=sorted(v[0]),message=sorted(v[1])) for k,v in schema.items()])
table('usage-shapes',[dict(usage=k[0],cost=k[1],count=v) for k,v in usage_shapes.items()])
print(a.out)
