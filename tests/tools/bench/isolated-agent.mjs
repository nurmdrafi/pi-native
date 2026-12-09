// Offline Pi fixture: mirror only public harness resources, never credentials.
import { copyFileSync, existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

export function isolatedAgentEnv(root) {
  const agent = join(root, 'agent');
  mkdirSync(agent, { recursive: true });
  for (const name of ['AGENTS.md', 'settings.json']) copyFileSync(join(repo, name), join(agent, name));
  for (const name of ['extensions', 'skills', 'prompts', 'rules', 'agents', 'themes']) {
    if (existsSync(join(repo, name))) symlinkSync(join(repo, name), join(agent, name), 'dir');
  }
  // npm prepends the checkout's dependency bin, which can be an older Pi than
  // the installed harness. Use the same installed Pi as an interactive run.
  const path = (process.env.PATH ?? '').split(delimiter)
    .filter((entry) => resolve(entry) !== resolve(repo, 'node_modules/.bin')).join(delimiter);
  return { PATH: path, LANG: process.env.LANG, HOME: root, PI_CODING_AGENT_DIR: agent, PI_OFFLINE: '1' };
}
