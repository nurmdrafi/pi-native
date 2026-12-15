#!/bin/sh
# Fresh clone or repair: sh scripts/setup.sh [--check | --install]
set -eu

ROOT=$(CDPATH='' cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
case "${1-}:$#" in
  :0) MODE=setup ;;
  --check:1) MODE=check ;;
  --install:1) MODE=install ;;
  --help:1|-h:1)
    echo 'Usage: sh scripts/setup.sh [--check | --install]'
    echo '  --check    report prerequisites without changing anything'
    echo '  --install  install missing system prerequisites, then build the checkout'
    exit 0 ;;
  *) echo 'Usage: sh scripts/setup.sh [--check | --install]' >&2; exit 2 ;;
esac

fail() { printf '!! %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }
OS=$(uname -s)
case "$OS" in Darwin|Linux) ;; *) fail "unsupported OS: $OS" ;; esac
PATH="$ROOT/bin:$PATH"
export PATH

find_tools() {
  # Non-interactive shells do not necessarily load PATH from shell profiles.
  if [ "$OS" = Darwin ] && ! have brew; then
    for prefix in /opt/homebrew /usr/local; do
      if [ -x "$prefix/bin/brew" ]; then
        PATH="$prefix/bin:$PATH"
        break
      fi
    done
  fi
  if ! have cargo && [ -x "${CARGO_HOME:-$HOME/.cargo}/bin/cargo" ]; then
    PATH="${CARGO_HOME:-$HOME/.cargo}/bin:$PATH"
  fi
  managed_node="${XDG_DATA_HOME:-$HOME/.local/share}/pi-node/current/bin"
  if ! node_ready && [ -x "$managed_node/node" ]; then PATH="$managed_node:$PATH"; fi
  if ! have pi; then
    for dir in "${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/bin" "${XDG_BIN_HOME:-$HOME/.local/bin}"; do
      if [ -x "$dir/pi" ]; then PATH="$dir:$PATH"; break; fi
    done
  fi
}

node_ready() {
  have node && have npm && node -e '
    const [major, minor] = process.versions.node.split(".").map(Number);
    process.exitCode = major > 22 || (major === 22 && minor >= 19) ? 0 : 1;
  ' >/dev/null 2>&1
}
# Edition 2024 let chains in the workspace require at least Rust 1.88.
rust_version_ready() {
  version=$("$1" --version 2>/dev/null) || return 1
  set -- $version
  [ "$#" -ge 2 ] || return 1
  major=${2%%.*}
  minor=${2#*.}
  minor=${minor%%.*}
  [ "$major" -gt 1 ] || { [ "$major" -eq 1 ] && [ "$minor" -ge 88 ]; }
}
rust_ready() { rust_version_ready cargo && rust_version_ready rustc; }
build_ready() {
  if [ "$OS" = Darwin ]; then xcode-select -p >/dev/null 2>&1 || return 1; fi
  have cc && have make || return 1
  linker=$(cc -print-prog-name=ld 2>/dev/null) && [ -n "$linker" ] && have "$linker" || return 1
  printf 'int main(void) { return 0; }\n' | cc -x c -fsyntax-only - >/dev/null 2>&1
}
link_probe() (
  tmp=$(mktemp -d "${TMPDIR:-/tmp}/pi-setup-link.XXXXXX") || exit 1
  trap 'rm -f "$tmp/probe"; rmdir "$tmp"' 0
  trap 'exit 1' HUP INT TERM
  printf 'int main(void) { return 0; }\n' | cc -x c - -o "$tmp/probe"
)
rg_ready() { have rg && printf 'ab\n' | rg -qP 'a(?=b)' 2>/dev/null; }
pi_ready() {
  have pi && node scripts/link-pi.mjs --check "$(command -v pi)" >/dev/null 2>&1
}

check_tools() {
  missing=0
  for tool in git curl; do
    if ! have "$tool"; then echo "!! missing: $tool" >&2; missing=1; fi
  done
  if ! build_ready; then
    echo '!! missing: C build tools (macOS: Xcode Command Line Tools; Linux: cc and make)' >&2
    missing=1
  fi
  if ! rust_ready; then echo '!! missing: usable Cargo and rustc >=1.88' >&2; missing=1; fi
  if ! node_ready; then
    echo '!! missing: Node >=22.19 and npm (cannot check host Pi packages yet)' >&2
    missing=1
  elif ! pi_ready; then
    echo '!! missing: Pi launcher and resolvable host Pi packages' >&2
    missing=1
  fi
  if [ "$OS" = Darwin ] && ! have brew && { ! have git || { ! rust_ready && ! have rustup; }; }; then
    echo '== Homebrew is needed if setup provisions missing macOS packages'
  fi
  return "$missing"
}

root_package_command() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  else
    have sudo || fail 'install the missing Linux packages as root, or make sudo available'
    sudo "$@"
  fi
}

# pidoc helper CLIs (gh: GitHub issues; jq: payload piping) come from the system
# package manager — rg and fd are Cargo-built later in this script. Best
# effort: failures stay non-fatal and pidoc reports what is still missing.
install_helper_clis() {
  have gh && have jq && return 0
  case "$OS" in
    Darwin)
      if ! have brew; then
        echo '== gh/jq: Homebrew not found; install manually if needed'
      else
        have gh || { echo '== installing gh (GitHub CLI)'; brew install gh || echo '!! gh install failed; pidoc will warn'; }
        have jq || { echo '== installing jq'; brew install jq || echo '!! jq install failed; pidoc will warn'; }
      fi
      ;;
    Linux)
      if have dnf; then
        if [ "$(id -u)" -eq 0 ] || have sudo; then
          set --
          have gh || set -- "$@" gh
          have jq || set -- "$@" jq
          if [ "$#" -gt 0 ]; then
            root_package_command dnf install -y "$@" || echo '!! dnf install failed; pidoc will warn'
          fi
        else
          echo '== gh/jq: no root/sudo; install manually if needed'
        fi
      elif have apt-get; then
        if [ "$(id -u)" -eq 0 ] || have sudo; then
          root_package_command apt-get update || echo '!! apt-get update failed; pidoc will warn'
          have jq || { echo '== installing jq'; root_package_command apt-get install -y jq || echo '!! jq install failed; pidoc will warn'; }
          if ! have gh; then
            # gh ships in the GitHub apt repo, not the Debian/Ubuntu defaults
            echo '== installing gh (GitHub CLI) from the cli.github.com apt repo'
            { root_package_command mkdir -p -m 755 /etc/apt/keyrings \
                && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
                  | root_package_command tee /etc/apt/keyrings/githubcli-archive-keyring.gpg >/dev/null \
                && printf 'deb [arch=%s signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main\n' "$(dpkg --print-architecture)" \
                  | root_package_command tee /etc/apt/sources.list.d/github-cli.list >/dev/null \
                && root_package_command apt-get update \
                && root_package_command apt-get install -y gh; } \
              || echo '!! gh install failed; pidoc will warn'
          fi
        else
          echo '== gh/jq: no root/sudo; install manually if needed'
        fi
      else
        echo '== gh/jq: no supported package manager; install manually if needed'
      fi
      ;;
  esac
  return 0
}

# npm install runs the package.json prepare script (husky), but it can be
# skipped (--ignore-scripts, a failed prepare, git missing at install time).
# Verify the hooks are actually wired so commitlint runs in this checkout.
ensure_husky() {
  git rev-parse --git-dir >/dev/null 2>&1 || return 0
  hooks_path=$(git config core.hooksPath 2>/dev/null) || hooks_path=
  case "$hooks_path" in
    '') ;;
    .husky/_|*/.husky/_) [ -f "$ROOT/.husky/_/h" ] && return 0 ;;
    *) return 0 ;;
  esac
  echo '== wiring husky git hooks (npm prepare was skipped)'
  npm run prepare --silent || fail 'npm run prepare (husky) failed; commit-msg hooks stay unwired'
  return 0
}

activate_rustup() {
  PATH="${CARGO_HOME:-$HOME/.cargo}/bin:$PATH"
}

install_system_tools() {
  case "$OS" in
    Darwin)
      have curl || fail 'macOS curl not found; restore it before running setup'
      if ! build_ready; then
        if ! xcode-select -p >/dev/null 2>&1; then
          xcode-select --install || true
          fail 'finish installing the Xcode Command Line Tools, then rerun setup --install'
        fi
        fail 'repair the selected Xcode developer tools, then rerun setup --install'
      fi
      if ! have brew && { ! have git || { ! rust_ready && ! have rustup; }; }; then
        have bash || fail 'bash is required by the official Homebrew installer'
        echo '== installing Homebrew (may prompt for confirmation or sudo)'
        installer=$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)
        bash -c "$installer"
        find_tools
        have brew || fail 'Homebrew not found after installation; activate its shell environment and rerun'
      fi
      if ! have git; then brew install git; fi
      if ! rust_ready; then
        if have rustup; then
          rustup update stable
          rustup default stable
          activate_rustup
        else
          brew install rust
          rust_prefix=$(brew --prefix rust)
          PATH="$rust_prefix/bin:$PATH"
        fi
      fi
      ;;
    Linux)
      if ! have git || ! have curl || ! build_ready; then
        set --
        if ! have git; then set -- "$@" git; fi
        if ! have curl; then set -- "$@" curl; fi
        if have apt-get; then
          if ! build_ready; then set -- "$@" build-essential; fi
          root_package_command apt-get update
          root_package_command apt-get install "$@"
        elif have dnf; then
          if ! build_ready; then set -- "$@" gcc make; fi
          root_package_command dnf install "$@"
        else
          fail 'install the missing Git, curl, or C build tools using your distribution package manager'
        fi
      fi
      if ! rust_ready; then
        if have rustup; then
          rustup update stable
          rustup default stable
        else
          echo '== installing the stable Rust toolchain via rustup'
          installer=$(curl -fsSL https://sh.rustup.rs)
          sh -c "$installer" rustup -y --no-modify-path
        fi
        activate_rustup
      fi
      ;;
  esac
  find_tools
  if ! node_ready || ! pi_ready; then
    echo '== installing Pi (the official installer also supplies Node if needed)'
    installer=$(curl -fsSL https://pi.dev/install.sh)
    sh -c "$installer"
    find_tools
  fi
}

find_tools
if ! have rex || ! rex new --help >/dev/null 2>&1; then
  echo '== optional: Rex is unavailable on this host (needed only for subagents)'
fi
if [ "$MODE" = check ]; then
  if ! have fd; then echo '== build will install fd via Cargo'; fi
  if ! rg_ready; then echo '== build will install PCRE2-enabled rg via Cargo'; fi
  if ! gitleaks version >/dev/null 2>&1; then
    echo '== Gitleaks unavailable; setup --install provisions it on supported macOS/Linux hosts'
  fi
fi
if ! check_tools; then
  if [ "$MODE" != install ]; then fail 'install the prerequisites, or rerun sh scripts/setup.sh --install'; fi
  install_system_tools
  check_tools || fail 'prerequisites still missing; resolve the checks above and rerun setup'
fi
if [ "$MODE" = check ]; then echo '== setup prerequisites ready'; exit 0; fi
link_probe || fail 'C compiler cannot link an executable; repair the platform C build tools'
if [ "$MODE" = install ] && ! gitleaks version >/dev/null 2>&1; then
  echo '== installing Gitleaks into this checkout'
  sh scripts/lib/install-gitleaks.sh || fail 'Gitleaks install failed; install gitleaks onto PATH and rerun setup'
fi
install_helper_clis

echo "== setup: $ROOT"
. "$ROOT/scripts/lib/install-native.sh"
. "$ROOT/scripts/lib/setup-deps.sh"

npm install --no-audit --no-fund
ensure_husky
node scripts/link-pi.mjs "$(command -v pi)"
sync_browser_tools_deps
sh scripts/install-media-preview.sh
mkdir -p bin
cat > bin/pidoc <<'EOF'
#!/bin/sh
ROOT=$(CDPATH='' cd "$(dirname "$0")/.." && pwd)
managed_node="${XDG_DATA_HOME:-$HOME/.local/share}/pi-node/current/bin/node"
if ! command -v node >/dev/null 2>&1 && [ -x "$managed_node" ]; then
  exec "$managed_node" "$ROOT/skills/pidoc/scripts/pidoc.mjs" "$@"
fi
exec node "$ROOT/skills/pidoc/scripts/pidoc.mjs" "$@"
EOF
chmod +x bin/pidoc

# A single locked workspace build; use the signing helper for every native tool.
CARGO_TARGET_DIR="$ROOT/rust-tools/target" cargo build --manifest-path rust-tools/Cargo.toml --release --locked --workspace
for tool in pidx piread piwrite piedit pibash outline docheck; do
  install_native "rust-tools/target/release/$tool" "bin/$tool"
done
if ! rg_ready; then
  cargo install ripgrep --locked --features pcre2 --root "$ROOT"
fi
if ! have fd; then cargo install fd-find --locked --root "$ROOT"; fi
(cd dashboard && npm install --no-audit --no-fund && npm run build)

node skills/pidoc/scripts/pidoc.mjs
echo '== setup complete. Add this checkout bin/ to PATH.'
