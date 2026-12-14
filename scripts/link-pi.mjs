#!/usr/bin/env node
// Resolve the Pi host before touching gitignored npm dependencies. Pi can be
// installed by the official release manager or by npm, with TUI hoisted or nested.
import { execFileSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const AGENT = '@earendil-works/pi-coding-agent';
const TUI = '@earendil-works/pi-tui';
const args = process.argv.slice(2);
const check = args[0] === '--check';
if (check) args.shift();

function real(path) {
  try { return realpathSync(path); } catch { return null; }
}

function managedModules(install) {
  try {
    const version = readFileSync(join(install, 'current-version'), 'utf8').trim();
    if (/^[\w.+-]+$/.test(version) && version !== '.' && version !== '..') {
      return join(install, 'releases', version, 'node_modules');
    }
  } catch { /* not a managed install */ }
}

function launcherOnPath() {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    const file = resolve(dir, 'pi');
    try { accessSync(file, constants.X_OK); return file; } catch { /* next PATH entry */ }
  }
}

function packagesAt(modules) {
  if (!modules) return;
  const agent = join(modules, AGENT);
  if (!existsSync(join(agent, 'package.json'))) return;
  const tui = [join(agent, 'node_modules', TUI), join(modules, TUI)]
    .find(dir => existsSync(join(dir, 'package.json')));
  if (tui) return [[AGENT, realpathSync(agent)], [TUI, realpathSync(tui)]];
}

function hostPackages(launcher) {
  const installedLauncher = launcher && real(launcher);
  for (const file of [installedLauncher, launcher].filter(Boolean)) {
    // Managed Pi launchers live in <agent>/bin; npm launchers resolve into the package.
    for (let dir = dirname(resolve(file)); dirname(dir) !== dir; dir = dirname(dir)) {
      if (basename(dir) === 'pi-coding-agent' && basename(dirname(dir)) === '@earendil-works') {
        const packages = packagesAt(dirname(dirname(dir)));
        if (packages) return packages;
      }
    }
    const packages = packagesAt(managedModules(join(dirname(file), '..', 'install')));
    if (packages) return packages;
  }
  const managed = process.env.PI_MANAGED_INSTALL_ROOT;
  if (managed) {
    const packages = packagesAt(managedModules(managed));
    if (packages) return packages;
  }
  return packagesAt(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim());
}

const packages = hostPackages(args[0] ?? launcherOnPath());
if (!packages) {
  console.error('link-pi: cannot find the host Pi and TUI packages; install Pi or run sh scripts/setup.sh --install');
  process.exit(1);
}
if (!check) {
  for (const [name, target] of packages) {
    const link = join(ROOT, 'node_modules', name);
    if (real(link) === target) continue;
    rmSync(link, { recursive: true, force: true });
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(target, link, 'dir');
    console.log(`link-pi: ${name} -> ${target}`);
  }
}
