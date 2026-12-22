import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

function scratch(t) {
  const root = mkdtempSync(join(tmpdir(), 'pi-setup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (name, data, mode = 0o644) => {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data, { mode });
  };
  const copy = (name) => {
    const dest = join(root, name);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(new URL(`../../${name}`, import.meta.url), dest);
  };
  return { root, write, copy };
}

function setupFixture(t, os = 'Darwin') {
  const { root, write, copy } = scratch(t);
  copy('scripts/setup.sh');
  write('dashboard/.keep', '');
  write('.husky/_/h', '');
  write('scripts/lib/install-native.sh', 'install_native() { printf "signed %s\\n" "$2" >> "$TRACE"; }');
  write('scripts/lib/setup-deps.sh', 'sync_browser_tools_deps() { :; }');
  write('scripts/install-media-preview.sh', ':');
  const mock = (name, body = ':') => write(`mock/${name}`, `#!/bin/sh\n${body}\n`, 0o755);
  mkdirSync(join(root, 'mock'));
  for (const name of ['dirname', 'mkdir', 'chmod', 'cat', 'sh', 'mktemp', 'rm', 'rmdir']) {
    const builtin = spawnSync('sh', ['-c', 'command -v "$1"', 'sh', name], { encoding: 'utf8' }).stdout.trim();
    symlinkSync(builtin, join(root, 'mock', name), 'file');
  }
  for (const tool of ['curl', 'rg', 'fd', 'make', 'ld', 'xcode-select', 'gitleaks']) mock(tool);
  mock('git', 'case "$1" in config) echo .husky/_;; esac');
  mock('cc', 'if [ "$1" = -print-prog-name=ld ]; then echo ld; fi');
  const mockRust = (version = '1.96.0') => {
    for (const tool of ['cargo', 'rustc']) mock(tool,
      `case "$1" in --version) echo '${tool} ${version}';; *) printf '${tool} %s\\n' "$*" >> "$TRACE";; esac`);
  };
  const installRust = `for tool in cargo rustc; do
    printf '#!/bin/sh\\ncase "$1" in --version) echo "%s 1.96.0";; esac\\n' "$tool" > "$HOME/mock/$tool"
    chmod +x "$HOME/mock/$tool"
  done`;
  mock('uname', `echo ${os}`);
  mock('node', `case "$1 $2" in
    '-e '*) exit 0 ;;
    'scripts/link-pi.mjs --check') [ -f "$HOME/pi-ready" ] ;;
    scripts/link-pi.mjs*) echo linked >> "$TRACE" ;;
    skills/pidoc/scripts/pidoc.mjs*) exit "$HEALTH_STATUS" ;;
  esac`);
  mock('npm', 'printf "npm %s\\n" "$*" >> "$TRACE"');
  mock('pi');
  mock('brew', `if [ "$1" = --prefix ]; then echo "$HOME"; exit; fi
    printf 'brew %s\\n' "$*" >> "$TRACE"
    if [ "$*" = "install rust" ]; then
      ${installRust}
    fi`);
  const trace = join(root, 'trace');
  return {
    root, mock, mockRust, installRust, write,
    trace: () => existsSync(trace) ? readFileSync(trace, 'utf8') : '',
    run: (args, extra = {}) => spawnSync('/bin/sh', [join(root, 'scripts/setup.sh'), ...args], {
      encoding: 'utf8', env: { HOME: root, TMPDIR: root, PATH: join(root, 'mock'), TRACE: trace, HEALTH_STATUS: '0', ...extra },
    }),
  };
}

test('setup --check reports missing prerequisites before project work', (t) => {
  const f = setupFixture(t);
  const result = f.run(['--check']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing: usable Cargo/);
  assert.match(result.stdout, /optional: Rex is unavailable/);
  assert.match(result.stderr, /missing: Pi launcher/);
  assert.equal(f.trace(), '');
  assert.equal(existsSync(join(f.root, 'bin')), false);
});

test('check reports build-provisioned tools and default builds them without Rex', (t) => {
  const f = setupFixture(t);
  f.mockRust();
  f.write('pi-ready', '');
  f.mock('rg', 'exit 2');
  rmSync(join(f.root, 'mock', 'fd'));
  const check = f.run(['--check']);
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /optional: Rex/);
  assert.match(check.stdout, /will install fd/);
  assert.match(check.stdout, /will install PCRE2-enabled rg/);
  assert.equal(f.trace(), '');
  assert.equal(existsSync(join(f.root, 'bin')), false);

  const setup = f.run([]);
  assert.equal(setup.status, 0, setup.stderr);
  assert.match(f.trace(), /cargo install ripgrep --locked --features pcre2/);
  assert.match(f.trace(), /cargo install fd-find --locked/);
  assert.match(f.trace(), /brew install gh\nbrew install jq/);
  assert.doesNotMatch(f.trace(), /brew install (git|rust)|rex/);
});

test('Gitleaks is reported by check, provisioned only by --install, and reused once available', (t) => {
  const f = setupFixture(t);
  f.mockRust();
  f.write('pi-ready', '');
  f.mock('gitleaks', 'exit 127');
  f.write('scripts/lib/install-gitleaks.sh', `
    echo gitleaks-bootstrap >> "$TRACE"
    mkdir -p bin
    printf '#!/bin/sh\\n[ "$1" = version ]\\n' > bin/gitleaks
    chmod +x bin/gitleaks
  `);
  const check = f.run(['--check']);
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /Gitleaks unavailable/);
  assert.equal(f.trace(), '');
  assert.equal(f.run([]).status, 0);
  assert.doesNotMatch(f.trace(), /gitleaks-bootstrap/);
  for (let i = 0; i < 2; i++) {
    const result = f.run(['--install']);
    assert.equal(result.status, 0, result.stderr);
  }
  assert.equal(f.trace().match(/gitleaks-bootstrap/g)?.length, 1);
});

test('Rex must be executable on the host but is never a core prerequisite', (t) => {
  const f = setupFixture(t);
  f.mockRust();
  f.write('pi-ready', '');
  f.mock('rex', 'exit 126');
  const unavailable = f.run(['--check']);
  assert.equal(unavailable.status, 0, unavailable.stderr);
  assert.match(unavailable.stdout, /optional: Rex is unavailable/);
  f.mock('rex', '[ "$*" = "new --help" ]');
  const available = f.run(['--check']);
  assert.equal(available.status, 0, available.stderr);
  assert.doesNotMatch(available.stdout, /optional: Rex/);
});

test('check distinguishes old Rust and a Pi check skipped without Node', (t) => {
  const f = setupFixture(t);
  f.mockRust('1.87.0');
  f.mock('node', 'exit 1');
  const check = f.run(['--check']);
  assert.equal(check.status, 1);
  assert.match(check.stderr, /Cargo and rustc >=1\.88/);
  assert.match(check.stderr, /cannot check host Pi packages yet/);
  assert.doesNotMatch(check.stderr, /missing: Pi launcher/);
  assert.equal(f.trace(), '');
});

test('default setup stops before npm if the compiler cannot link', (t) => {
  const f = setupFixture(t, 'Linux');
  f.mockRust();
  f.write('pi-ready', '');
  f.mock('cc', `case "$1" in -print-prog-name=ld) echo ld;; *) case " $* " in *' -o '*) exit 1;; esac;; esac`);
  const result = f.run([]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /C compiler cannot link/);
  assert.equal(f.trace(), '');
});

test('setup --install provisions missing macOS packages before building', (t) => {
  const f = setupFixture(t);
  f.write('pi-ready', '');
  const result = f.run(['--install']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(f.trace(), /^brew install rust\nbrew install gh\nbrew install jq\nnpm install/m);
  assert.match(f.trace(), /signed bin\/superbash/);
  assert.match(f.trace(), /signed bin\/pidx/);
  assert.doesNotMatch(f.trace(), /signed bin\/(?:piread|piedit|piwrite)/);
  assert.match(result.stdout, /setup complete/);
});

test('setup --install uses apt and rustup for missing Linux prerequisites', (t) => {
  const f = setupFixture(t, 'Linux');
  f.write('pi-ready', '');
  f.write('bin/.keep', '');
  f.mock('id', 'echo 0');
  rmSync(join(f.root, 'mock', 'git'));
  f.mock('apt-get', `printf 'apt-get %s\\n' "$*" >> "$TRACE"
    if [ "$1" = install ]; then printf '#!/bin/sh\\ncase "$1" in config) echo .husky/_;; esac\\n' > "$HOME/mock/git"; chmod +x "$HOME/mock/git"; fi`);
  f.mock('curl', `printf 'curl %s\\n' "$*" >> "$TRACE"
    cat <<'INSTALLER'
${f.installRust}
INSTALLER`);
  // keep the gh apt-repo setup hermetic: no real /etc writes, deterministic trace
  rmSync(join(f.root, 'mock', 'mkdir'));
  f.mock('mkdir', 'printf "mkdir %s\\n" "$*" >> "$TRACE"');
  f.mock('tee', 'printf "tee %s\\n" "$1" >> "$TRACE"; cat >/dev/null');
  f.mock('dpkg', 'case "$1" in --print-architecture) echo amd64;; esac');
  const result = f.run(['--install']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(f.trace(), /^apt-get update\napt-get install git\ncurl -fsSL https:\/\/sh\.rustup\.rs\napt-get update\napt-get install -y jq\nmkdir -p -m 755 \/etc\/apt\/keyrings\ncurl -fsSL https:\/\/cli\.github\.com\/packages\/githubcli-archive-keyring\.gpg\ntee \/etc\/apt\/keyrings\/githubcli-archive-keyring\.gpg\ntee \/etc\/apt\/sources\.list\.d\/github-cli\.list\napt-get update\napt-get install -y gh\nnpm install/m);
});

test('setup installs Pi before local npm dependencies if the host is missing', (t) => {
  const f = setupFixture(t);
  f.mockRust();
  f.mock('curl', `printf 'curl %s\\n' "$*" >> "$TRACE"
    printf '%s\\n' ': > "$HOME/pi-ready"'`);
  const result = f.run(['--install']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(f.trace(), /^curl -fsSL https:\/\/pi\.dev\/install\.sh\nbrew install gh\nbrew install jq\nnpm install/m);
});

test('setup returns failure rather than printing success if the health check fails', (t) => {
  const f = setupFixture(t);
  f.write('pi-ready', '');
  f.mockRust();
  f.mock('gh');
  f.mock('jq');
  const result = f.run(['--install'], { HEALTH_STATUS: '1' });
  assert.equal(result.status, 1, result.stderr);
  assert.doesNotMatch(f.trace(), /brew install/);
  assert.doesNotMatch(result.stdout, /setup complete/);
});

test('setup wires husky hooks when npm prepare was skipped', (t) => {
  const f = setupFixture(t);
  f.mockRust();
  f.write('pi-ready', '');
  f.mock('git', 'case "$1" in config) exit 1;; esac'); // core.hooksPath unset
  const result = f.run([]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /wiring husky git hooks/);
  assert.match(f.trace(), /npm run prepare --silent/);
});

test('setup leaves a custom git hooksPath alone', (t) => {
  const f = setupFixture(t);
  f.mockRust();
  f.write('pi-ready', '');
  f.mock('git', 'case "$1" in config) echo /etc/git-hooks;; esac');
  const result = f.run([]);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(f.trace(), /npm run prepare/);
});

test('link-pi checks and links the managed release, including hoisted TUI and the exact AI package', (t) => {
  const { root, write, copy } = scratch(t);
  copy('scripts/link-pi.mjs');
  write('install/current-version', '1.2.3\n');
  write('bin/pi', '#!/bin/sh\nexit 0\n', 0o755);
  const modules = 'install/releases/1.2.3/node_modules';
  for (const name of ['pi-coding-agent', 'pi-tui', 'pi-ai', 'pi-schema']) {
    write(`${modules}/@earendil-works/${name}/package.json`, '{}');
    write(`node_modules/@earendil-works/${name}/package.json`, '{"version":"stale"}');
  }
  const nestedAi = `${modules}/@earendil-works/pi-coding-agent/node_modules/@earendil-works/pi-ai`;
  write(`${nestedAi}/package.json`, '{"version":"host-nested"}');
  // npm scripts prepend the stale local Pi launcher. The external host must win.
  write('node_modules/.bin/pi', '#!/bin/sh\nexit 0\n', 0o755);
  const run = (...flags) => spawnSync(process.execPath, [join(root, 'scripts/link-pi.mjs'), ...flags], {
    encoding: 'utf8', env: { ...process.env, PATH: [join(root, 'node_modules/.bin'), join(root, 'bin'), process.env.PATH].join(':') },
  });
  assert.equal(run('--check').status, 0);
  assert.match(readFileSync(join(root, 'node_modules/@earendil-works/pi-tui/package.json'), 'utf8'), /stale/);
  assert.match(readFileSync(join(root, 'node_modules/@earendil-works/pi-ai/package.json'), 'utf8'), /stale/);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  for (const name of ['pi-coding-agent', 'pi-tui', 'pi-ai', 'pi-schema']) {
    assert.equal(realpathSync(join(root, `node_modules/@earendil-works/${name}`)), realpathSync(join(root, name === 'pi-ai' ? nestedAi : `${modules}/@earendil-works/${name}`)));
  }
});
