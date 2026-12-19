#!/usr/bin/env python3
"""Compare two Superbash binaries on fixed local workloads (macOS)."""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import platform
import resource
import runpy
import statistics
import subprocess
import tempfile
import time


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("old", type=Path)
    parser.add_argument("new", type=Path)
    parser.add_argument("--trials", type=int, default=5)
    parser.add_argument("--launches", type=int, help="compare batches of short commands using the default shell")
    parser.add_argument("--output-fixture", action="store_true", help="check preview size and lossless recovery")
    parser.add_argument("--large-output-fixture", action="store_true", help="measure a streamed 17 MiB repeated-output fixture")
    args = parser.parse_args()
    if platform.system() != "Darwin" or not 1 <= args.trials <= 10:
        parser.error("requires macOS and 1 to 10 trials")
    binaries = [str(p.resolve(strict=True)) for p in (args.old, args.new)]
    if args.large_output_fixture:
        helpers = runpy.run_path(str(Path(__file__).with_name("freehand-process-tree.py")))
        usage_type = helpers["RusageV0"]
        process_tree = helpers["process_tree"]
        tick = helpers["tick_seconds"]()
        libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
        libproc.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
        libproc.proc_pid_rusage.restype = ctypes.c_int
        count = 4096 * 300
        line = b"progress ready\n"
        expected = hashlib.sha256(line * count).hexdigest()
        command = f"awk 'BEGIN {{for (i=0; i<{count}; i++) print \"progress ready\"}}'"
        env = {"PATH": "/usr/bin:/bin", "HOME": "/private/tmp", "TMPDIR": "/private/tmp"}
        results = {"old": [], "new": []}
        for trial in range(args.trials):
            for index in ([0, 1] if trial % 2 == 0 else [1, 0]):
                before = resource.getrusage(resource.RUSAGE_CHILDREN)
                start = time.monotonic()
                peak_rss = 0
                peak_tree_rss = 0
                counters = {}
                with tempfile.TemporaryFile() as stdout, tempfile.TemporaryFile() as stderr:
                    proc = subprocess.Popen([binaries[index], "--command", command], env=env,
                                            stdout=stdout, stderr=stderr)
                    while proc.poll() is None:
                        usage = usage_type()
                        if libproc.proc_pid_rusage(proc.pid, 0, ctypes.byref(usage)) == 0:
                            peak_rss = max(peak_rss, usage.rss)
                        tree_rss, _, _ = process_tree(proc.pid, libproc, counters, tick)
                        peak_tree_rss = max(peak_tree_rss, tree_rss)
                        time.sleep(0.01)
                    stdout.seek(0)
                    stderr.seek(0)
                    if proc.returncode or stderr.read():
                        raise RuntimeError("Superbash failed")
                    receipt = json.load(stdout)
                if receipt.get("exit_code") != 0:
                    raise RuntimeError("Unexpected shell exit")
                digest = hashlib.sha256()
                with Path(receipt["fullOutputPath"]).open("rb") as recovery:
                    for chunk in iter(lambda: recovery.read(65536), b""):
                        digest.update(chunk)
                if digest.hexdigest() != expected:
                    raise RuntimeError("Full output differs from the raw fixture")
                after = resource.getrusage(resource.RUSAGE_CHILDREN)
                results[("old", "new")[index]].append({
                    "cpu_ms": round(1000 * (after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime), 3),
                    "wall_ms": round(1000 * (time.monotonic() - start), 2),
                    "sampled_root_peak_rss_mib": round(peak_rss / 2**20, 2),
                    "sampled_tree_peak_rss_mib": round(peak_tree_rss / 2**20, 2),
                    "preview_bytes": len(receipt["text"].encode()),
                    "recovery_matches": True,
                })
        median = {name: {key: statistics.median(row[key] for row in rows)
                         for key in rows[0] if key != "recovery_matches"} for name, rows in results.items()}
        print(json.dumps({"platform": platform.platform(), "binary_sha256": [
                              hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in binaries],
                          "command": command, "raw_bytes": len(line) * count,
                          "sampling_ms": 10, "trials": args.trials, "median": median, "results": results}, indent=2))
        return
    if args.output_fixture:
        env = {"PATH": "/usr/bin:/bin", "HOME": "/private/tmp", "TMPDIR": "/private/tmp"}
        results = {}
        commands = ["seq 1 5000", "i=0; while [ $i -lt 300 ]; do printf 'progress ready\\n'; i=$((i+1)); done"]
        for command in commands:
            raw = subprocess.check_output(["/bin/sh", "-c", command], env=env)
            variants = {}
            for name, binary in zip(("old", "new"), binaries):
                receipt = json.loads(subprocess.check_output([binary, "--command", command], env=env))
                if receipt.get("exit_code") != 0:
                    raise RuntimeError("Unexpected shell exit")
                recovered = Path(receipt["fullOutputPath"]).read_bytes() == raw
                if not recovered:
                    raise RuntimeError("Full output differs from the raw fixture")
                variants[name] = {"preview_bytes": len(receipt["text"].encode()),
                                  "structured_bytes": len(receipt["structured_output"].encode()),
                                  "recovery_matches": recovered}
            results[command] = {"raw_bytes": len(raw), "results": variants}
        print(json.dumps(results, indent=2))
        return
    if args.launches is not None:
        if not 1 <= args.launches <= 1000:
            parser.error("launches must be between 1 and 1000")
        env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOME": "/private/tmp"}
        results = {"old": [], "new": []}
        for trial in range(args.trials):
            for index in ([0, 1] if trial % 2 == 0 else [1, 0]):
                before = resource.getrusage(resource.RUSAGE_CHILDREN)
                start = time.monotonic()
                for _ in range(args.launches):
                    run = subprocess.run([binaries[index], "--command", "printf ok"], env=env,
                                         capture_output=True, check=True)
                    receipt = json.loads(run.stdout)
                    if receipt.get("exit_code") != 0 or receipt.get("text") != "ok" or run.stderr:
                        raise RuntimeError("Unexpected shell output")
                after = resource.getrusage(resource.RUSAGE_CHILDREN)
                results[("old", "new")[index]].append({
                    "cpu_ms": round(1000 * (after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime), 3),
                    "wall_ms": round(1000 * (time.monotonic() - start), 2),
                })
        medians = {variant: {key: statistics.median(row[key] for row in rows) for key in rows[0]}
                   for variant, rows in results.items()}
        print(json.dumps({"platform": platform.platform(), "launches_per_trial": args.launches,
                          "trials": args.trials, "path_entries": len(env["PATH"].split(os.pathsep)),
                          "median": medians, "results": results}, indent=2))
        return
    helpers = runpy.run_path(str(Path(__file__).with_name("freehand-process-tree.py")))
    tick = helpers["tick_seconds"]()
    usage_type = helpers["RusageV0"]
    libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
    libproc.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
    libproc.proc_pid_rusage.restype = ctypes.c_int
    workloads = {"quiet": "sleep 1; printf ok", "active": "i=0; while [ $i -lt 20 ]; do printf 'ok\\n'; sleep 0.02; i=$((i+1)); done"}
    results = {name: {"old": [], "new": []} for name in workloads}
    env = {"PATH": "/usr/bin:/bin", "HOME": "/private/tmp", "SUPERBASH_SHELL": "/bin/sh"}
    for trial in range(args.trials):
        for name, command in workloads.items():
            expected = "ok" if name == "quiet" else "ok\n" * 20
            for index in ([0, 1] if trial % 2 == 0 else [1, 0]):
                before = resource.getrusage(resource.RUSAGE_CHILDREN)
                cpu_before = before.ru_utime + before.ru_stime
                start = time.monotonic()
                proc = subprocess.Popen([binaries[index], "--command", command, "--timeout", "10"],
                                        env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                previous = None
                peak = 0.0
                peak_tree_rss = 0
                counters = {}
                while True:
                    usage = usage_type()
                    now = time.monotonic()
                    if libproc.proc_pid_rusage(proc.pid, 0, ctypes.byref(usage)) == 0:
                        cpu = (usage.user + usage.system) * tick
                        if previous:
                            peak = max(peak, 100 * max(0, cpu - previous[1]) / (now - previous[0]))
                        previous = (now, cpu)
                    tree_rss, _, _ = helpers["process_tree"](proc.pid, libproc, counters, tick)
                    peak_tree_rss = max(peak_tree_rss, tree_rss)
                    if proc.poll() is not None:
                        break
                    time.sleep(0.01)
                stdout, stderr = proc.communicate()
                if proc.returncode or stderr:
                    raise RuntimeError("Superbash failed")
                receipt = json.loads(stdout)
                if receipt.get("exit_code") != 0 or receipt.get("text") != expected:
                    raise RuntimeError("Unexpected shell output")
                after = resource.getrusage(resource.RUSAGE_CHILDREN)
                results[name][("old", "new")[index]].append({
                    "cpu_ms": round(1000 * (after.ru_utime + after.ru_stime - cpu_before), 3),
                    "root_sampled_peak_cpu_pct": round(peak, 2),
                    "sampled_tree_peak_rss_mib": round(peak_tree_rss / 2**20, 2),
                    "wall_ms": round(1000 * (time.monotonic() - start), 2),
                })
    medians = {name: {variant: {key: statistics.median(row[key] for row in rows)
                               for key in rows[0]} for variant, rows in variants.items()}
               for name, variants in results.items()}
    print(json.dumps({"platform": platform.platform(), "binary_sha256": [
                          hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in binaries],
                      "sampling_ms": 10,
                      "trials": args.trials, "median": medians, "results": results}, indent=2))


if __name__ == "__main__":
    main()
