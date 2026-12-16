// Offline Pi fixture: mirror only public harness resources, never credentials.
import { copyFileSync, existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

export function isolatedAgentEnv(root, searchPath = process.env.PATH ?? '') {
  const agent = join(root, 'agent');
  mkdirSync(agent, { recursive: true });
  for (const name of ['AGENTS.md', 'settings.json']) copyFileSync(join(repo, name), join(agent, name));
  for (const name of ['extensions', 'skills', 'prompts', 'rules', 'agents', 'themes']) {
    if (existsSync(join(repo, name))) symlinkSync(join(repo, name), join(agent, name), 'dir');
  }
  // Prefer the installed harness's Pi, but keep the checkout dependency as
  // the fallback for clean CI and fresh development checkouts.
  const dependencyBin = resolve(repo, 'node_modules/.bin');
  const path = [...searchPath.split(delimiter)
    .filter((entry) => entry && resolve(entry) !== dependencyBin), dependencyBin].join(delimiter);
  return { PATH: path, LANG: process.env.LANG, HOME: root, PI_CODING_AGENT_DIR: agent, PI_OFFLINE: '1' };
}
