#!/usr/bin/env bash
# Build disposable variants from committed sources; do not touch installed binaries.
set -euo pipefail
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
cd "$root"
scratch=$(mktemp -d "${TMPDIR:-/tmp}/pi-recovery-radii.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
git archive HEAD rust-tools | tar -x -C "$scratch"
for radius in 12 3 6; do
  python3 - "$scratch/rust-tools/piread/src/bounds.gen.rs" "$radius" <<'PY'
from pathlib import Path
import re
import sys

source = Path(sys.argv[1])
text, count = re.subn(r"(pub const READ_LOCATE_CONTEXT: u64 = )\d+;",
                       lambda m: m[1] + sys.argv[2] + ";", source.read_text())
assert count == 1
source.write_text(text)
PY
  cargo build --offline --locked --release --manifest-path "$scratch/rust-tools/Cargo.toml" \
    -p piread --target-dir "$scratch/target" >&2
  install -m 0755 "$scratch/target/release/piread" "$scratch/piread-$radius"
  printf '\nContext radius: %s\n' "$radius"
  PI_READ_BIN="$scratch/piread-$radius" node benchmark/edit-recovery/bench.mjs "${1:-60}" | grep native-fused
done

python3 - "$scratch" <<'PY'
from pathlib import Path
import json
import subprocess
import sys

root = Path(sys.argv[1])
radii = (3, 6, 12)
print("\nAnchor length | complete numbered lines for radius 3 / 6 / 12")
for length in (3, 6, 9, 12, 13, 17):
    anchor = ["BEGIN intended"] + [f"line {n}: context" for n in range(2, length)] + ["END intended"]
    fixture = root / "larger-anchor.txt"
    fixture.write_text("unrelated filler\n" * 25 + "\n".join(anchor) + "\n" + "unrelated filler\n" * 25)
    expected = "\n".join(f"{i}:{line}" for i, line in enumerate(anchor, start=26))
    measured = []
    for radius in radii:
        stdout = subprocess.check_output([str(root / f"piread-{radius}"), "--path", str(fixture),
                                          "--hits", "BEGIN intended"], text=True)
        measured.append(expected in json.loads(stdout)["content"])
    assert measured == [length <= radius + 1 for radius in radii], (length, measured)
    print(length, "|", " / ".join("yes" if match else "no" for match in measured))
PY
