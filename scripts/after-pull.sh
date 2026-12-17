#!/bin/sh
# after-pull.sh — keep the machine-local harness setup in sync after a pull.
# Invoked by .husky/post-merge and .husky/post-rewrite on macOS + Linux.
#
# Repairs project dependencies and runs pidoc. Missing system prerequisites
# are reported, never provisioned here. Always exits 0.
set -u

ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$ROOT" || exit 0

echo "== after-pull: syncing setup ($(uname -s))"

# Shared installer: copy + chmod + macOS adhoc re-sign. A bare `cp` leaves the
# signature hashes stale and the kernel SIGKILLs the binary on exec.
. "$ROOT/scripts/lib/install-native.sh"
. "$ROOT/scripts/lib/progress.sh"
. "$ROOT/scripts/lib/setup-deps.sh"

# Keep the final pidoc health check unwrapped so its FAIL/WARN rows are visible.
ui_total 10

# 1. Node deps + host Pi links. Repair missing packages even on unchanged pulls.
if command -v npm >/dev/null 2>&1; then
  changed=0
  if [ ! -d node_modules ] || ! npm_deps_present .; then changed=1; fi
  if git rev-parse --verify -q ORIG_HEAD >/dev/null 2>&1 &&
     ! git diff --quiet ORIG_HEAD HEAD -- package.json package-lock.json 2>/dev/null; then
    changed=1
  fi
  if [ "$changed" = 1 ]; then
    ui_run "npm deps (manifest changed or dependency missing) + host links" \
      sh -c 'npm install --no-audit --no-fund && node scripts/link-pi.mjs'
  else
    ui_run "npm deps up to date + host links" node scripts/link-pi.mjs
  fi
else
  ui_step "npm deps — npm not found (install Node, then: sh scripts/setup.sh)"
fi

ui_run "pi-media-preview launcher" sh scripts/install-media-preview.sh
ui_run "browser-tools CDP script deps" sync_browser_tools_deps

# 1b. dashboard UI (dashboard/dist is gitignored; the dashboard server serves
#     it, so a fresh checkout has source but no UI until this builds it).
#     Rebuild when dist is missing or this pull touched dashboard sources.
if [ -d dashboard ] && [ -f dashboard/package.json ]; then
  if command -v npm >/dev/null 2>&1; then
    dash_changed=0
    if [ ! -f dashboard/dist/index.html ] || ! npm_deps_present dashboard; then dash_changed=1; fi
    if git rev-parse --verify -q ORIG_HEAD >/dev/null 2>&1 &&
       ! git diff --quiet ORIG_HEAD HEAD -- dashboard/package.json \
         dashboard/package-lock.json dashboard/src dashboard/index.html \
         dashboard/vite.config.ts dashboard/scripts 2>/dev/null; then
      dash_changed=1
    fi
    if [ "$dash_changed" = 1 ]; then
      ui_run "dashboard UI (dist missing or sources changed): deps + build" \
        sh -c 'cd dashboard && npm install --no-audit --no-fund && npm run build'
    else
      ui_step "dashboard UI up to date (dist present, sources unchanged)"
    fi
  else
    ui_step "dashboard UI — npm not found (install Node, then: cd dashboard && npm install && npm run build)"
  fi
fi

# 2. pidoc shim (bin/ is gitignored, so git never delivers it)
mkdir -p bin
cat > bin/pidoc <<EOF
#!/bin/sh
exec node "$ROOT/skills/pidoc/scripts/pidoc.mjs" "\$@"
EOF
chmod +x bin/pidoc

# 2b. Kill daemons started from older binaries BEFORE any install: a live
#     daemon keeps bin/<tool> busy ("Text file busy") and the cp fails.
#     Each session lazily restarts them from the fresh binaries on its
#     next native tool call (one-shot fallback covers the gap).
if command -v pkill >/dev/null 2>&1; then
  pkill -f "$ROOT/bin/(pibash|piread|piedit|piwrite) --serve" 2>/dev/null || true
fi

# 3. piread (native read tool — registers unconditionally; Rust is the only
#    executor, so a missing binary is a tool error, not a built-in route).
#    Always rebuilt —
#    cargo is incremental, so a no-op rebuild stays cheap; pidx staleness is
#    handled by the pidoc --fix step below. Builds from the rust-tools
#    workspace (-p).
PIREAD_CRATE=rust-tools/piread
PIREAD_TARGET=rust-tools/target/release/piread
if [ -d "$PIREAD_CRATE/src" ] && [ -f "$PIREAD_CRATE/Cargo.toml" ]; then
  CARGO=$(command -v cargo || true)
  [ -z "$CARGO" ] && [ -x "$HOME/.cargo/bin/cargo" ] && CARGO="$HOME/.cargo/bin/cargo"
  if [ -n "$CARGO" ]; then
      ui_run "piread: build + install (cargo --release)" \
        sh -c 'cd rust-tools && exec "$1" build --release -p piread' sh "$CARGO" \
        && install_native "$PIREAD_TARGET" bin/piread \
        || echo "!! piread: build/install failed — the piread tool will reject until rebuilt" >&2
  else
    ui_step "piread: cargo not found — the piread tool will reject until Rust is installed"
  fi
fi

# 4. piedit (native edit tool — registers unconditionally; Rust is the only
#    executor, so a missing binary is a tool error, not a built-in route).
#    Always rebuilt
#    like piread; builds from the rust-tools workspace (-p).
PIEDIT_CRATE=rust-tools/piedit
PIEDIT_TARGET=rust-tools/target/release/piedit
if [ -d "$PIEDIT_CRATE/src" ] && [ -f "$PIEDIT_CRATE/Cargo.toml" ]; then
  CARGO=$(command -v cargo || true)
  [ -z "$CARGO" ] && [ -x "$HOME/.cargo/bin/cargo" ] && CARGO="$HOME/.cargo/bin/cargo"
  if [ -n "$CARGO" ]; then
      ui_run "piedit: build + install (cargo --release)" \
        sh -c 'cd rust-tools && exec "$1" build --release -p piedit' sh "$CARGO" \
        && install_native "$PIEDIT_TARGET" bin/piedit \
        || echo "!! piedit: build/install failed — the piedit tool will reject until rebuilt" >&2
  else
    ui_step "piedit: cargo not found — the piedit tool will reject until Rust is installed"
  fi
fi

# 5. pibash (native shell tool — registers unconditionally; Rust is the only
#    executor, so a missing binary is a tool error, not a built-in route).
#    Always rebuilt
#    like piread; builds from the rust-tools workspace (-p).
PIBASH_CRATE=rust-tools/pibash
PIBASH_TARGET=rust-tools/target/release/pibash
if [ -d "$PIBASH_CRATE/src" ] && [ -f "$PIBASH_CRATE/Cargo.toml" ]; then
  CARGO=$(command -v cargo || true)
  [ -z "$CARGO" ] && [ -x "$HOME/.cargo/bin/cargo" ] && CARGO="$HOME/.cargo/bin/cargo"
  if [ -n "$CARGO" ]; then
      ui_run "pibash: build + install (cargo --release)" \
        sh -c 'cd rust-tools && exec "$1" build --release -p pibash' sh "$CARGO" \
        && install_native "$PIBASH_TARGET" bin/pibash \
        || echo "!! pibash: build/install failed — the pibash tool will reject until rebuilt" >&2
  else
    ui_step "pibash: cargo not found — the pibash tool will reject until Rust is installed"
  fi
fi

# 5b. piwrite (native write tool — registers unconditionally; Rust is the only
#     executor, so a missing binary is a tool error, not a built-in route).
#     Always rebuilt like piread; builds from the rust-tools workspace (-p).
PIWRITE_CRATE=rust-tools/piwrite
PIWRITE_TARGET=rust-tools/target/release/piwrite
if [ -d "$PIWRITE_CRATE/src" ] && [ -f "$PIWRITE_CRATE/Cargo.toml" ]; then
  CARGO=$(command -v cargo || true)
  [ -z "$CARGO" ] && [ -x "$HOME/.cargo/bin/cargo" ] && CARGO="$HOME/.cargo/bin/cargo"
  if [ -n "$CARGO" ]; then
      ui_run "piwrite: build + install (cargo --release)" \
        sh -c 'cd rust-tools && exec "$1" build --release -p piwrite' sh "$CARGO" \
        && install_native "$PIWRITE_TARGET" bin/piwrite \
        || echo "!! piwrite: build/install failed — the piwrite tool will reject until rebuilt" >&2
  else
    ui_step "piwrite: cargo not found — the piwrite tool will reject until Rust is installed"
  fi
fi

# Retry standalone builds after a failed build or a local source edit, even
# when the current pull's ORIG_HEAD diff contains no native changes.
standalone_inputs_newer() {
  for tool in outline docheck; do
    set --
    for input in "rust-tools/$tool" rust-tools/Cargo.toml rust-tools/Cargo.lock \
      rust-tools/rust-toolchain.toml rust-tools/.cargo; do
      [ ! -e "$input" ] || set -- "$@" "$input"
    done
    if [ "$#" -gt 0 ] && [ -n "$(find "$@" -type f -newer "bin/$tool" -print -quit)" ]; then
      return 0
    fi
  done
  return 1
}

# Standalone Rust CLIs are also needed on the target machine after a pull.
if [ ! -x bin/outline ] || [ ! -x bin/docheck ] || standalone_inputs_newer ||
   { git rev-parse --verify -q ORIG_HEAD >/dev/null 2>&1 &&
     ! git diff --quiet ORIG_HEAD HEAD -- rust-tools/outline rust-tools/docheck \
       rust-tools/Cargo.toml rust-tools/Cargo.lock rust-tools/rust-toolchain.toml; }; then
  CARGO=$(command -v cargo || true)
  [ -z "$CARGO" ] && [ -x "$HOME/.cargo/bin/cargo" ] && CARGO="$HOME/.cargo/bin/cargo"
  if [ -n "$CARGO" ]; then
    if ui_run "outline + docheck: build (cargo --release)" \
      sh -c 'cd rust-tools && exec "$1" build --locked --release -p outline -p docheck' sh "$CARGO"; then
      for tool in outline docheck; do
        install_native "rust-tools/target/release/$tool" "bin/$tool" ||
          echo "!! $tool: install failed" >&2
      done
    fi
  else
    ui_step "outline + docheck: cargo not found"
  fi
else
  ui_step "outline + docheck up to date"
fi

# 5c. Kill daemons started from older binaries: a pull can replace bin/*
#     while long-lived pi sessions keep serving from pre-pull daemons.
#     Each session lazily restarts them from the fresh binaries on its
#     next native tool call (one-shot fallback covers the gap).
ui_step "auto-heal: stale daemons + PATH pin"
if command -v node >/dev/null 2>&1; then
  node scripts/sync-agent-bin.mjs || true
fi

# 6. Full health check; --fix rebuilds pidx when missing/stale and applies
#    any other safe fix. FAIL/WARN rows print their own fix hints.
if command -v node >/dev/null 2>&1; then
  node skills/pidoc/scripts/pidoc.mjs --fix || true
else
  echo "!! node not found — cannot verify setup" >&2
fi

ui_finish "after-pull"

exit 0
