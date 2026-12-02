#!/bin/sh
# Install the Unix launcher in the machine-local bin directory.
set -eu
cd "$(dirname "$0")/.."
mkdir -p bin
if [ -d bin/pi-media-preview ]; then
  echo 'bin/pi-media-preview is a directory; cannot install launcher' >&2
  exit 1
fi
shim=$(mktemp bin/.pi-media-preview.XXXXXX)
trap 'rm -f "$shim"' EXIT
cat > "$shim" <<'EOF'
#!/bin/sh
exec node "$(dirname "$0")/../scripts/pi-media-preview.mjs" "$@"
EOF
chmod +x "$shim"
mv -f "$shim" bin/pi-media-preview
