#!/bin/sh
# Local, disposable pi-native installer prototype. No system install.
set -eu
die() { printf '%s\n' "try-pi-native: $*" >&2; exit 1; }
case "${1-}:$#" in
  --help:1|-h:1)
    printf '%s\n' 'Usage: sh scripts/try-pi-native.sh' \
      'Stage the checked-in pi-native profile and an existing Superbash binary in a temporary directory on macOS.' \
      'Run one mock tool turn without a provider, then remove the temporary profile.'
    exit 0 ;;
  :0) ;;
  *) die 'takes no arguments; pass --help for usage' ;;
esac

[ "$(uname -s)" = Darwin ] && [ -x /usr/bin/sandbox-exec ] ||
  die 'this offline prototype currently requires macOS with sandbox-exec'
root=$(CDPATH='' cd "$(dirname "$0")/.." && pwd -P)
node=$(command -v node) || die 'Node is not on PATH'
case "$node" in /*) ;; *) die 'Node must resolve to an installed executable' ;; esac
[ -x "$root/bin/superbash" ] || die 'build Superbash in this checkout first'
[ -d "$root/node_modules/@earendil-works/pi-coding-agent" ] ||
  die 'this checkout needs its local Pi SDK dependencies first'
[ -d "$root/node_modules/@earendil-works/pi-ai" ] ||
  die 'this checkout needs its local Pi AI SDK dependency first'

tmp_base=$(CDPATH='' cd /tmp && pwd -P)
scratch=$(mktemp -d "$tmp_base/pi-native-try.XXXXXXXX") || die 'cannot create a temporary profile'
cleanup() { rm -rf -- "$scratch"; }
trap cleanup 0
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir "$scratch/home" "$scratch/source" "$scratch/source/bin" "$scratch/run"
# Source comes from HEAD, not the live profile. Never copy credentials, caches,
# models, sessions, or untracked settings. Read installed SDK packages in place.
git -C "$root" archive HEAD AGENTS.md settings.json extensions prompts skills \
  benchmark/freehand-process-tree.mjs > "$scratch/source.tar"
tar -xf "$scratch/source.tar" -C "$scratch/source"
cp -p "$root/bin/superbash" "$scratch/source/bin/superbash"
ln -s "$root/node_modules" "$scratch/source/node_modules"

# Only the disposable directory is writable during the replay. Network access
# and inherited credentials are removed; the SDK uses an in-process fake model.
policy="(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (subpath \"$scratch\") (literal \"/dev/null\"))"
(
  cd "$scratch/run"
  env -i PATH="$(dirname "$node"):/usr/bin:/bin" HOME="$scratch/home" TMPDIR="$scratch/run" \
    PI_CODING_AGENT_DIR="$scratch/run/profile" PI_OFFLINE=1 \
    SUPERBASH_BIN="$scratch/source/bin/superbash" \
    /usr/bin/sandbox-exec -p "$policy" "$node" "$scratch/source/benchmark/freehand-process-tree.mjs" "$scratch/run" 1
) > "$scratch/receipt.json"
"$node" -e '
  const report = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
  if (report.rounds !== 1 || report.checked !== 1) process.exit(1);
' "$scratch/receipt.json"
printf '%s\n' 'PASS: isolated pi-native ran one verified Superbash tool turn without a provider.'
