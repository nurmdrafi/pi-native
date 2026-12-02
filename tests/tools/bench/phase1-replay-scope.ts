import { lstatSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

const tools = ['piedit', 'piread'];
const fixture = process.env.PI_REPLAY_FIXTURE;

export default function replayScope(pi: ExtensionAPI) {
  let ready = false;
  pi.on('session_start', (_event, ctx) => {
    const active = [...pi.getActiveTools()].sort();
    ready = !!fixture && fixture === basename(fixture) && fixture !== '.' && fixture !== '..' &&
      JSON.stringify(active) === JSON.stringify(tools);
    process.stderr.write(`phase1-replay-scope ${JSON.stringify({ ready, active, model: ctx.model?.id })}\n`);
    if (!ready) pi.setActiveTools([]);
  });
  pi.on('tool_call', (event, ctx) => {
    if (ready && fixture && tools.includes(event.toolName)) {
      const target = join(ctx.cwd, fixture);
      const path = 'path' in event.input ? event.input.path : undefined;
      if ((path === fixture || path === `./${fixture}` || path === target) &&
        lstatSync(target, { throwIfNoEntry: false })?.isFile()) return;
    }
    return { block: true, reason: 'Replay scope: only the regular fixture file in the replay workspace is available.' };
  });
}
