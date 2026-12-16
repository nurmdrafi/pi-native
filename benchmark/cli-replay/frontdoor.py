#!/usr/bin/env python3
"""macOS offline CLI front-door overhead, not agent or provider latency."""
import argparse
import json
import os
from pathlib import Path
import platform
import statistics
import subprocess
import tempfile
import time

parser = argparse.ArgumentParser(description=__doc__)
for name in ("node", "pi", "omp", "claude", "codex"):
    parser.add_argument("--" + name, required=True, type=Path)
parser.add_argument("--pairs", type=int, default=20)
args = parser.parse_args()
if platform.system() != "Darwin" or not 2 <= args.pairs <= 100:
    parser.error("requires macOS and 2–100 repetitions")
for key in ("node", "pi", "omp", "claude", "codex"):
    path = getattr(args, key)
    if not path.is_absolute() or not path.is_file() or not os.access(path, os.X_OK):
        parser.error(f"{key} must be an absolute local executable path")

arms = {"pi-native-entry": [args.node, args.pi], "omp": [args.omp],
        "claude": [args.claude], "codex": [args.codex]}
with tempfile.TemporaryDirectory(prefix="cli-frontdoor-", dir="/private/tmp") as folder:
    root = Path(folder)
    profile = f'(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (literal "/dev/null") (subpath "{root}"))'
    def run(arm, flag, home):
        home.mkdir(exist_ok=True)
        env = dict(HOME=str(home), TMPDIR=str(home), PATH=f"{args.node.parent}:/usr/bin:/bin",
                   XDG_CONFIG_HOME=str(home/"config"), XDG_CACHE_HOME=str(home/"cache"),
                   XDG_DATA_HOME=str(home/"data"), XDG_STATE_HOME=str(home/"state"),
                   PI_CODING_AGENT_DIR=str(home/"pi"), CODEX_HOME=str(home/"codex"),
                   CLAUDE_CONFIG_DIR=str(home/"claude"), PI_OFFLINE="1")
        start = time.perf_counter_ns()
        r = subprocess.run(["/usr/bin/sandbox-exec", "-p", profile, *arms[arm], flag],
                           cwd=root, env=env, capture_output=True, timeout=10)
        ms = (time.perf_counter_ns() - start)/1_000_000
        if r.returncode != 0 or not r.stdout.strip():
            raise RuntimeError(f"{arm} {flag}: exit {r.returncode}, stdout {len(r.stdout)} B")
        return ms, r.stdout

    versions = {arm: run(arm, "--version", root/f"version-{arm}")[1].decode().strip() for arm in arms}
    results = []
    for flag in ("--version", "--help"):
        for fresh in (True, False):
            samples = {arm: [] for arm in arms}
            for i in range(args.pairs + 3):
                keys = list(arms)
                order = keys[i % len(keys):] + keys[:i % len(keys)]
                for arm in order:
                    home = root/f"h-{flag[2:]}-{arm}-{i if fresh else 'same'}"
                    ms, out = run(arm, flag, home)
                    if i >= 3:
                        samples[arm].append((ms, len(out)))
            for arm, rows in samples.items():
                times = sorted(t for t, _ in rows)
                results.append(dict(flag=flag, home="fresh" if fresh else "reused", arm=arm,
                                    p50_ms=round(statistics.median(times), 3),
                                    p95_ms=round(times[(95*len(times)+99)//100-1], 3),
                                    stdout_bytes=sorted(set(n for _, n in rows)),
                                    samples_ms=[round(t, 3) for t, _ in rows]))
    print(json.dumps(dict(machine=platform.machine(), macos=platform.mac_ver()[0],
                          versions=versions, repetitions=args.pairs, results=results), indent=2))
