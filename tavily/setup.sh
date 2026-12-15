#!/usr/bin/env bash
# Portable Tavily CLI setup (macOS + Linux). Run after `git pull` in ~/.pi/agent.
# Installs tvly CLI, persists PATH, cleans corrupt auth state, and symlinks
# ~/.tavily to the auth dir synced via this repo.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"  # ~/.pi/agent
AUTH_DIR="$REPO_DIR"  # setup.sh lives in the auth dir
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"

# 0. Skip if already set up (auth dir already linked)
if [ -L "$HOME/.tavily" ] && [ "$(readlink "$HOME/.tavily")" = "$AUTH_DIR" ]; then
  echo ">> Tavily already set up. Skipping."
  exit 0
fi

# 1. Install tvly CLI if missing
if ! command -v tvly >/dev/null 2>&1; then
  echo ">> Installing tvly CLI..."
  if ! command -v uv >/dev/null 2>&1; then
    echo ">> Installing uv..."
    curl -LsSf https://astral.sh/uv/install.sh | sh
  fi
  command -v uv >/dev/null 2>&1 || { echo "!! uv install failed"; exit 1; }
  curl -fsSL https://cli.tavily.com/install.sh | bash
fi
command -v tvly >/dev/null 2>&1 || { echo "!! tvly install failed"; exit 1; }

# 1b. Make ~/.local/bin persistent for the user's login shell (macOS + Linux)
for RC in "$HOME/.zshrc" "$HOME/.bashrc" "$HOME/.profile"; do
  [ -f "$RC" ] || continue
  if ! grep -q '\.local/bin' "$RC" 2>/dev/null; then
    printf '\n# Added by Tavily CLI setup\nexport PATH="$HOME/.local/bin:$PATH"\n' >> "$RC"
    echo ">> Added ~/.local/bin to PATH in $RC"
  fi
  break  # only the first existing rc
done

# 2. Symlink ~/.tavily -> repo auth dir
mkdir -p "$AUTH_DIR"

# 2b. Clean stale/corrupt auth state so `tvly login` isn't confused later
if [ -f "$HOME/.tavily/session.json" ] \
   && ! jq -e 'type == "object" and (keys | map(test("^[a-zA-Z_]+$")) | length == length)' \
        "$HOME/.tavily/session.json" >/dev/null 2>&1; then
  echo ">> session.json corrupt; removing for fresh login"
  rm -f "$HOME/.tavily/session.json"
fi
rm -f "$HOME/.tavily/.config.json.lock"

if [ -e "$HOME/.tavily" ] && [ ! -L "$HOME/.tavily" ]; then
  cp -R "$HOME/.tavily/." "$AUTH_DIR/" 2>/dev/null || true
  rm -rf "$HOME/.tavily"
fi
ln -sfn "$AUTH_DIR" "$HOME/.tavily"

# 3. Check auth; login if needed
AUTH_OUT="$(tvly auth 2>&1 || true)"
if grep -qi "not authenticated" <<<"$AUTH_OUT"; then
  echo ">> Not authenticated. Run: tvly login"
else
  echo ">> Tavily authenticated and ready."
fi
