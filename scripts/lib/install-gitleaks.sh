#!/bin/sh
# Install the pinned upstream Gitleaks binary into this checkout, without sudo.
set -eu
ROOT=$(CDPATH='' cd "$(dirname "$0")/../.." && pwd)
VERSION=8.30.1
# Digests from the upstream v8.30.1 checksums file. Never execute an unverified download.
case "$(uname -s):$(uname -m)" in
  Darwin:arm64) platform=darwin_arm64; sha=b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5 ;;
  Darwin:x86_64) platform=darwin_x64; sha=dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709 ;;
  Linux:aarch64|Linux:arm64) platform=linux_arm64; sha=e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080 ;;
  Linux:x86_64) platform=linux_x64; sha=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb ;;
  *) echo '!! no bundled Gitleaks download for this platform; install gitleaks onto PATH' >&2; exit 1 ;;
esac
mkdir -p "$ROOT/bin"
tmp=$(mktemp -d "$ROOT/bin/.gitleaks.XXXXXX")
trap 'rm -f "$tmp/archive" "$tmp/gitleaks"; rmdir "$tmp"' 0
trap 'exit 1' HUP INT TERM
asset=gitleaks_${VERSION}_${platform}.tar.gz
curl --proto '=https' --proto-redir '=https' -fsSL --connect-timeout 10 --max-time 120 \
  -o "$tmp/archive" "https://github.com/gitleaks/gitleaks/releases/download/v$VERSION/$asset"
node -e '
  const fs = require("node:fs"), { createHash } = require("node:crypto");
  const digest = createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex");
  if (digest !== process.argv[2]) { console.error("!! Gitleaks archive checksum mismatch"); process.exit(1); }
' "$tmp/archive" "$sha"
tar -xOzf "$tmp/archive" gitleaks > "$tmp/gitleaks"
chmod +x "$tmp/gitleaks"
[ "$("$tmp/gitleaks" version)" = "$VERSION" ]
mv -f "$tmp/gitleaks" "$ROOT/bin/gitleaks"
