#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, relative, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

const usage = 'Usage: node scripts/pi-freehand.mjs <local-pi-image> <disposable-workspace> [--model ID] [--online-openai] [--json] [-- PROMPT]';
const prompt = 'Your task workspace is /workspace. Bash is the only tool. The session sends your tool results back to you. You choose how to do the task, including when to write scripts or run checks. A response without a tool call ends the turn.';
function main([image, path, ...args]) {
  if (image === '--help' && !path) return console.log(usage);
  if (!image || !path || !/^[a-z0-9][a-zA-Z0-9._:/@-]*$/.test(image)) throw Error(usage);
  let model, task, online = false, json = false;
  while (args.length) {
    const flag = args.shift();
    if (flag === '--' && args.length === 1 && args[0]) { task = args.shift(); break; }
    if (flag === '--model' && !model && /^[a-z0-9][a-z0-9._:/-]*$/i.test(args[0] ?? '')) { model = args.shift(); continue; }
    if (flag === '--online-openai' && !online) { online = true; continue; }
    if (flag === '--json' && !json) { json = true; continue; }
    throw Error(usage);
  }
  const work = realpathSync(path);
  const fromWork = relative(work, realpathSync(homedir()));
  const fromHome = relative(realpathSync(homedir()), work);
  const within = (p) => !isAbsolute(p) && p !== '..' && !p.startsWith('..' + sep);
  if (within(fromWork) || !within(fromHome) || fromHome.split(sep).some(p => p.startsWith('.')) || /[,\r\n"]/.test(work)) {
    throw Error('Choose a non-hidden disposable directory below your home, not your home or agent config.');
  }
  if (json && !task) throw Error('--json requires a non-interactive task after --.');
  if (online && (!model || !process.env.OPENAI_API_KEY)) throw Error('Online runs require --model and a scoped OPENAI_API_KEY.');
  const shell = [
    'run', '--rm', '--pull=never', '--read-only', '--cap-drop=ALL',
    '--security-opt=no-new-privileges', '--pids-limit=256', '--user', process.getuid() && process.getgid() ? process.getuid()+':'+process.getgid() : '1000:1000',
    '--network', online ? 'bridge' : 'none',
    '--tmpfs', '/tmp:rw,nosuid,nodev,mode=1777',
    '--mount', 'type=bind,src='+work+',dst=/workspace',
    '--workdir', '/workspace', '--env', 'HOME=/tmp',
    '--env', 'PI_CODING_AGENT_DIR=/tmp/pi-agent',
    '--env', 'PI_SKIP_VERSION_CHECK=1',
  ];
  if (online) shell.push('--env','OPENAI_API_KEY');
  if (!task && process.stdin.isTTY && process.stdout.isTTY) shell.push('-it');
  const pi = [
    '--offline', '--no-approve', '--no-context-files', '--no-extensions', '--no-mcp',
    '--no-skills', '--no-prompt-templates', '--no-themes', '--no-session',
    '--tools','bash','--system-prompt',prompt,
  ];
  if (online) pi.push('--provider','openai');
  if (model) pi.push('--model',model);
  if (json) pi.push('--mode','json');
  if (task) pi.push('--print','--',task);
  if (!online && task) throw Error('A model prompt needs --online-openai; offline mode is for startup inspection.');
  const result = spawnSync('docker', [...shell,'--entrypoint','pi',image,...pi], {stdio:'inherit'});
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
