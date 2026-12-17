// macOS, offline. Measure the pinned Pi host to first scripted request.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../',import.meta.url));
const localHost = join(root,'node_modules/.bin/pi');
const provider = join(root,'tests/tools/bench/bench-local-provider.ts');
const extensions = (...names) => names.flatMap(name=>['--extension',join(root,'extensions',name,'index.ts')]);
const native = extensions('piread','piedit','pibash');
const defaultGate = join(root, 'extensions/permission-gate/index.ts');
const baseline = process.argv[3] === '--compare-gate' && process.argv[4] ? resolve(process.argv[4]) : undefined;
const compareJiti = process.argv[3] === '--compare-jiti-cache' && process.argv.length === 4;
const compareNode = process.argv[3] === '--compare-node-cache' && process.argv.length <= 5;
const warmLoadout = process.argv[3] === '--warm-loadout' && process.argv.length <= 5;
const gateTrace = process.argv[3] === '--compare-gate-wrapper' && process.argv.length <= 5;
const host = (compareNode || warmLoadout || gateTrace) && process.argv[4] ? resolve(process.argv[4]) : localHost;
const core = ['--tools','piread,piedit,pibash,piwrite',...native,...extensions('piwrite')];
assert.ok(process.argv.length <= 3 || (process.argv.length === 5 && baseline) || compareJiti || compareNode || warmLoadout || gateTrace,
  'Usage: startup-isolation.mjs [trials [--compare-gate BASELINE_ENTRY | --compare-jiti-cache | --compare-node-cache [PI_ENTRY] | --warm-loadout [PI_ENTRY] | --compare-gate-wrapper [PI_ENTRY]]]');
const groups = gateTrace ? [
  ['native core', core, undefined, true, 'unset', 'direct'],
  ['gate direct', core, defaultGate, true, 'unset', 'direct'],
  ['gate with reused wrapper', core, defaultGate, true, 'unset', 'trace-reused'],
  ['gate with fresh wrapper', core, defaultGate, true, 'unset', 'trace-fresh'],
] : warmLoadout ? [
  ['host only', ['--no-tools'], undefined, true, 'unset'],
  ['Pi built-ins', ['--tools','read,edit,bash,write'], undefined, true, 'unset'],
  ['native core', core, undefined, true, 'unset'],
  ['native core + gate', core, defaultGate, true, 'unset', 'direct'],
  ['native core + gate + dormant pidx', [...core, ...extensions('pidx')], defaultGate, true, 'unset', 'direct'],
] : compareNode ? [
  ['Node compile cache unset', ['--tools', 'piread,piedit,pibash', ...native], defaultGate, true, 'unset'],
  ['Node compile cache reused', ['--tools', 'piread,piedit,pibash', ...native], defaultGate, true, 'reused'],
] : compareJiti ? [
  ['fresh transform cache', ['--tools', 'piread,piedit,pibash', ...native], defaultGate, false],
  ['reused transform cache', ['--tools', 'piread,piedit,pibash', ...native], defaultGate, true],
] : baseline ? [
  ['baseline gate', ['--tools', 'piread,piedit,pibash', ...native], baseline],
  ['current gate', ['--tools', 'piread,piedit,pibash', ...native], defaultGate],
] : [
  ['host only',['--no-tools']],
  ['Pi built-ins',['--tools','read,edit,bash']],
  ['native tools',['--tools','piread,piedit,pibash',...native]],
  ['native + gate',['--tools','piread,piedit,pibash',...native], defaultGate],
];
const n = Number(process.argv[2] ?? 15);
assert.ok(process.platform==='darwin' && Number.isInteger(n) && n>=1 && n<=30,
  'Use on macOS with 1–30 measured trials per arm and cache condition.');
const output = [];
const tmp = mkdtempSync('/tmp/pi-startup-isolation-');
const profile = `(version 1)(allow default)(deny network*)(deny file-write*)
  (allow file-write* (literal "/dev/null") (subpath "/private/tmp/${basename(tmp)}"))`;

function stats(list) {
  const sorted = [...list].sort((a,b)=>a-b);
  const mid = Math.floor(sorted.length/2);
  const decimal = value=>Number(value.toFixed(3));
  return { p50:decimal(sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2),
    p95:decimal(sorted[Math.ceil(sorted.length*.95)-1]) };
}
function traceWrapper(dir, gateEntry) {
  mkdirSync(dir, { recursive:true });
  const wrapper = join(dir, 'trace-gate.ts');
  writeFileSync(join(dir, 'clock.ts'), 'export const start = performance.now();\n');
  writeFileSync(wrapper, [
    "import { writeFileSync } from 'node:fs';",
    "import { start } from './clock.ts';",
    "import gate from " + JSON.stringify(gateEntry) + ";",
    "const phases = { importMs:performance.now()-start, registrationMs:0, handlers:{} };",
    "const record = () => writeFileSync(process.env.PI_BENCH_GATE_TRACE,JSON.stringify(phases));",
    "export default function(pi) {",
    "  const started = performance.now();",
    "  gate(new Proxy(pi, { get(target, key, receiver) {",
    "    if (key !== 'on') return Reflect.get(target,key,receiver);",
    "    return (event, fn) => {",
    "      if (event !== 'session_start' && event !== 'before_agent_start') return target.on(event, fn);",
    "      return target.on(event, async (...args) => {",
    "        const time = performance.now();",
    "        try { return await fn(...args); }",
    "        finally { phases.handlers[event] = (phases.handlers[event] ?? 0) + performance.now()-time; record(); }",
    "      });",
    "    };",
    "  }}));",
    "  phases.registrationMs = performance.now()-started;",
    "  record();",
    "}",
  ].join('\n'));
  return wrapper;
}
const reusedWrapper = gateTrace ? traceWrapper(join(tmp,'shared-wrapper'),defaultGate) : undefined;

function run(arm, args, gateEntry, reuseTransformCache, trial, mode, gateMode) {
  const own = mkdtempSync(join(tmp,'run-'));
  const home = join(own,'home');
  const agent = join(own,'agent');
  const cache = mode === 'unset' ? undefined
    : mode === 'fresh' ? join(own,'compile') : join(tmp,'reused-compile');
  for(const dir of [home,agent,cache].filter(Boolean)) mkdirSync(dir,{recursive:true});
  const processTmp = reuseTransformCache ? join(tmp, 'shared-tmp') : own;
  if (reuseTransformCache) mkdirSync(processTmp, { recursive: true });
  const file = join(own,'first-request.json');
  const phases = join(own, 'gate-phases.json');
  const gateArgs = [];
  if (gateEntry && gateMode === 'direct') {
    gateArgs.push('--extension', gateEntry);
  } else if (gateEntry && gateMode?.startsWith('trace-')) {
    gateArgs.push('--extension', gateMode === 'trace-reused' ? reusedWrapper : traceWrapper(own, gateEntry));
  } else if (gateEntry) {
    const wrapper = join(own, 'timed-gate.ts');
    writeFileSync(join(own, 'start.ts'), 'export const start = performance.now();\n');
    writeFileSync(wrapper, [
      "import { writeFileSync } from 'node:fs';",
      "import { start } from './start.ts';",
      "import gate from " + JSON.stringify(gateEntry) + ";",
      "const importMs = performance.now() - start;",
      "export default function (pi) {",
      "  const started = performance.now();",
      "  gate(pi);",
      "  const registrationMs = performance.now() - started;",
      "  writeFileSync(" + JSON.stringify(phases) + ", JSON.stringify({importMs, registrationMs}), {flag:'wx'});",
      "}",
    ].join('\n'));
    gateArgs.push('--extension', wrapper);
  }
  const env = {
    PATH:`${dirname(process.execPath)}:/usr/bin:/bin:/opt/homebrew/bin`,
    HOME:home, TMPDIR:processTmp, PI_CODING_AGENT_DIR:agent,
    ...(cache ? { NODE_COMPILE_CACHE:cache } : {}),
    PI_OFFLINE:'1', PI_BENCH_FIRST_REQUEST:file,
    ...(gateMode?.startsWith('trace-') ? {PI_BENCH_GATE_TRACE:phases} : {}),
    ...((compareJiti || compareNode || warmLoadout || gateTrace) ? { JITI_FS_CACHE:'1', JITI_RESPECT_TMPDIR_ENV:'1' } : {}),
    PGATE_CONFIG:join(root,'extensions/permission-gate/config.json'),
    PGATE_EDIT_ANCHOR_GUARD:'error', PGATE_EDIT_REGION_GUARD:'error',
  };
  const start = performance.timeOrigin + performance.now();
  const child = spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,
    host,'--no-extensions','--no-mcp','--no-skills','--no-prompt-templates','--no-context-files',
    ...args,...gateArgs,'--extension',provider,'--provider','bench-local','--model','bench-local',
    '--mode','json','--no-session','--','Say Done.'],
  { cwd:own,env,encoding:'utf8',timeout:15000,maxBuffer:1024*1024 });
  const exitMs = performance.timeOrigin + performance.now() - start;
  assert.equal(child.status,0,`${arm} ${mode} ${trial}: ${child.error ?? child.stderr} ${child.stdout.slice(-600)}`);
  const events = child.stdout.trim().split('\n').map(x=>JSON.parse(x));
  assert.ok(events.some(e=>e.type==='agent_settled') && events.some(e=>e.type==='message_end' &&
    e.message?.role==='assistant' && e.message.content[0]?.text==='Done'), 'response not completed');
  assert.ok(!events.some(e=>e.type==='tool_execution_start'),'tools must not execute');
  const {epochMs,cpu,active,pidx,gate:gateLoaded}=JSON.parse(readFileSync(file,'utf8'));
  const expected=args[0]==='--no-tools' ? [] : args[1].split(',');
  assert.deepEqual([...active].sort(),expected.sort(),`${arm}: wrong active tools`);
  assert.equal(gateLoaded,Boolean(gateEntry),`${arm}: wrong gate registration`);
  if (warmLoadout) {
    assert.equal(pidx, args.includes(join(root,'extensions/pidx/index.ts')), arm + ': wrong pidx command registration');
    assert.ok(!active.includes('pidx'), 'dormant pidx entered active tool schemas');
  }
  const requestMs = epochMs-start;
  assert.ok(requestMs>0 && requestMs<=exitMs, 'bad time order');
  const gatePhases = gateEntry && gateMode !== 'direct'
    ? JSON.parse(readFileSync(phases, 'utf8')) : undefined;
  if (gateMode?.startsWith('trace-')) assert.ok(gatePhases?.handlers, arm + ': missing trace');
  if (gatePhases) {
    assert.ok(gatePhases.importMs > 0 && gatePhases.registrationMs > 0 &&
      gatePhases.importMs + gatePhases.registrationMs < requestMs, 'bad phase times');
  }
  let transformCacheFiles;
  if (compareJiti || compareNode || warmLoadout || gateTrace) {
    transformCacheFiles = readdirSync(join(processTmp, 'jiti')).length;
    assert.ok(transformCacheFiles > 0, arm + ': transform cache was not populated');
  }
  let nodeCachePopulated;
  if (compareNode) {
    nodeCachePopulated = Boolean(cache && readdirSync(cache).some(dir =>
      readdirSync(join(cache, dir)).length > 0));
    assert.equal(nodeCachePopulated, mode === 'reused', arm + ': unexpected Node compile cache state');
  }
  rmSync(own,{recursive:true,force:true});
  return { requestMs, exitMs, cpuMs:(cpu.user+cpu.system)/1000, ...gatePhases, transformCacheFiles, nodeCachePopulated };
}
try {
  for(const mode of (compareJiti || compareNode || warmLoadout || gateTrace ? ['reused'] : ['fresh','reused'])){
    const samples=groups.map(()=>[]);
    for(let i=-3;i<n;i++){
      for(let j=0;j<groups.length;j++){
        const index=((i+j)%groups.length+groups.length)%groups.length;
        const [arm,args,gateEntry,reuseTransformCache,cacheMode,gateMode]=groups[index];
        const row=run(arm,args,gateEntry,reuseTransformCache,i,cacheMode ?? mode,gateMode);
        if(i>=0)samples[index].push(row);
      }
    }
    for(let i=0;i<groups.length;i++){
      const rows=samples[i];
      output.push({arm:groups[i][0],compileCache:groups[i][4] ?? mode,firstRequestMs:stats(rows.map(r=>r.requestMs)),
        exitMs:stats(rows.map(r=>r.exitMs)),cpuToRequestMs:stats(rows.map(r=>r.cpuMs)),
        ...(rows[0].importMs !== undefined ? { gateImportMs:stats(rows.map(r=>r.importMs)),
          gateRegistrationMs:stats(rows.map(r=>r.registrationMs)) } : {}),
        ...(rows[0].handlers ? Object.fromEntries(['session_start','before_agent_start'].map(event => {
          const times = rows.map(r=>r.handlers[event]).filter(Number.isFinite);
          return [event, { observed: times.length, ms: times.length ? stats(times) : null }];
        })) : {}),samples:rows});
    }
  }
  console.log(JSON.stringify({host:JSON.parse(readFileSync(resolve(dirname(realpathSync(host)), '../../package.json'),'utf8')).version,
    node:process.version,arch:process.arch,runsPerCondition:n,results:output},null,2));
} finally { rmSync(tmp,{recursive:true,force:true}); }
