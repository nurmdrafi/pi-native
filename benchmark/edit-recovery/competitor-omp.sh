#!/bin/bash
# Run the release binary only with a disposable HOME and the macOS network
# sandbox. A synthetic key lets the CLI start; no model turn is sent.
set -euo pipefail
binary=${1:-}
runs=${2:-60}
if [[ $binary != /* || ! -x $binary || ! $runs =~ ^[1-9][0-9]{0,2}$ || $runs -gt 200 ]]; then
  echo "Usage: $0 /absolute/path/to/omp [runs: 1..200]" >&2
  exit 2
fi
if [[ ! -x /usr/bin/sandbox-exec ]]; then
  echo "This runner requires the macOS sandbox; refusing to run without it." >&2
  exit 2
fi
here="$(cd "$(dirname "$0")" && pwd)"
d="$(mktemp -d /tmp/pi-omp-compare.XXXXXX)"
trap 'rm -rf -- "$d"' EXIT
mkdir "$d/home" "$d/work"
cp "$here/competitor-fixtures.mjs" "$d/competitor-fixtures.mjs"
# The explicit extension path is loaded by OMP as TypeScript-compatible JS.
cp "$here/competitor-omp-extension.mjs" "$d/driver.ts"
cd "$d/work"
profile='(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (literal "/dev/null") (subpath "/private/tmp/'"${d##*/}"'"))'
run() {
  env -i PATH=/usr/bin:/bin HOME="$d/home" TMPDIR="$d" OUT="$d/results.jsonl" \
    BENCH_RUNS="$runs" PI_NO_TITLE=1 PI_EDIT_VARIANT=hashline OPENAI_API_KEY=synthetic-no-network \
    /usr/bin/sandbox-exec -p "$profile" "$binary" "$@"
}
if [[ "$(run --version)" != omp/19.7.0 ]]; then
  echo "Expected omp/19.7.0. Revalidate the tool contract before comparing another release." >&2
  exit 2
fi
{
  printf '%s\n' '{"id":"fixtures","type":"prompt","message":"/edit-fixtures"}'
  for ((i=0;i<150;i++)); do
    [[ -s "$d/results.jsonl" ]] && break
    sleep .1
  done
} | run --provider openai --model gpt-4o-mini --offline --no-session --no-extensions \
   --extension "$d/driver.ts" --no-lsp --tools read,edit --mode rpc > "$d/rpc.jsonl"
if [[ ! -s "$d/results.jsonl" ]]; then
  cat "$d/rpc.jsonl" >&2
  exit 1
fi
cat "$d/results.jsonl"
