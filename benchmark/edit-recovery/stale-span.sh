#!/usr/bin/env bash
# Keep build artifacts and generated fixtures outside the checkout.
set -euo pipefail
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
cd "$root"
scratch=$(mktemp -d "${TMPDIR:-/tmp}/pi-stale-span.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
mkdir "$scratch/base"
git archive "${PI_BENCH_STALE_BASE:-1ddf81f}" rust-tools | tar -x -C "$scratch/base"
cargo build --offline --locked --release --manifest-path "$scratch/base/rust-tools/Cargo.toml" \
  -p piedit --target-dir "$scratch/target"
cp "$scratch/target/release/piedit" "$scratch/before"
# Keep different source manifests in separate target dirs for reproducibility.
cargo build --offline --locked --release --manifest-path rust-tools/Cargo.toml \
  -p piedit -p piread --target-dir "$scratch/after"
TMPDIR="$scratch/" PI_READ_BIN="$scratch/after/release/piread" node benchmark/edit-recovery/stale-span.mjs \
  "$scratch/before" "$scratch/after/release/piedit" "${1:-60}"
