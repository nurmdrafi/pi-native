#!/usr/bin/env python3
"""Compare Superbash builds on deterministic large logs, with recovery checks."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import shlex
import statistics
import subprocess
import tempfile
import time


def digest(path):
    result = hashlib.sha256()
    with open(path, "rb") as stream:
        for chunk in iter(lambda: stream.read(65536), b""):
            result.update(chunk)
    return result.hexdigest()


def run(binary, fixture, check=False):
    directory = fixture.parent
    env = {"PATH": "/usr/bin:/bin", "HOME": str(directory), "TMPDIR": str(directory)}
    before = resource.getrusage(resource.RUSAGE_CHILDREN)
    start = time.monotonic_ns()
    result = subprocess.run([str(binary), "--command", "cat " + shlex.quote(str(fixture))],
                            env=env, capture_output=True, check=True)
    wall = (time.monotonic_ns() - start) / 1e6
    after = resource.getrusage(resource.RUSAGE_CHILDREN)
    cpu = 1000 * (after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime)
    assert not result.stderr
    receipt = json.loads(result.stdout)
    assert receipt["exit_code"] == 0
    recovery = Path(receipt["fullOutputPath"]).resolve()
    assert recovery.parent == directory and recovery.name.startswith("superbash-")
    try:
        assert recovery.stat().st_size == fixture.stat().st_size
        if check:
            assert digest(recovery) == digest(fixture)
        preview = receipt["text"].replace(receipt["fullOutputPath"], "<recovery>")
        return {"wall_ms": round(wall, 3), "cpu_ms": round(cpu, 3),
                "preview_sha256": hashlib.sha256(preview.encode()).hexdigest()}
    finally:
        recovery.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--lines", type=int, default=900000)
    parser.add_argument("--trials", type=int, default=9)
    args = parser.parse_args()
    if args.lines < 500000 or not 3 <= args.trials <= 30:
        parser.error("use at least 500000 lines and 3 to 30 trials")
    binaries = [args.baseline.resolve(strict=True), args.candidate.resolve(strict=True)]
    with tempfile.NamedTemporaryFile(prefix="superbash-tail-fixture-", suffix=".log") as stream:
        fixture = Path(stream.name).resolve()
        for i in range(args.lines):
            stream.write(f"test module::case_{i:06d} ... ok in {i % 97:02d}ms\n".encode())
        stream.flush()
        expected = [run(binary, fixture, check=True)["preview_sha256"] for binary in binaries]
        assert expected[0] == expected[1], "previews differ"
        rows = [[], []]
        for trial in range(args.trials):
            for index in ([0, 1] if trial % 2 == 0 else [1, 0]):
                row = run(binaries[index], fixture)
                assert row.pop("preview_sha256") == expected[0], "preview changed"
                rows[index].append(row)
        result = {"lines": args.lines, "bytes": fixture.stat().st_size,
                  "binary_sha256": [digest(binary) for binary in binaries],
                  "trials": rows, "median": [
                      {key: statistics.median(row[key] for row in group) for key in group[0]}
                      for group in rows], "recovery_matches": True}
        print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
