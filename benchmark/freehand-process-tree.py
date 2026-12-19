#!/usr/bin/env python3
"""Sample local Freehand Pi SDK replay processes. No model or network is used."""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import statistics
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]


class RusageV0(ctypes.Structure):
    _fields_ = [("uuid", ctypes.c_uint8 * 16)] + [
        (name, ctypes.c_uint64) for name in
        ("user", "system", "pkg_idle", "interrupt", "pageins", "wired", "rss", "footprint", "start", "exit")
    ]


def tick_seconds():
    timebase = (ctypes.c_uint32 * 2)()
    kernel = ctypes.CDLL(None)
    assert kernel.mach_timebase_info(ctypes.byref(timebase)) == 0 and timebase[1]
    return timebase[0] / timebase[1] / 1e9


def process_tree(root_pid, libproc, counters, seconds_per_tick):
    # Query children in-process so sampling does not spawn processes or
    # contaminate RUSAGE_CHILDREN in callers.
    list_children = libproc.proc_listchildpids
    list_children.argtypes = [ctypes.c_int, ctypes.c_void_p, ctypes.c_int]
    list_children.restype = ctypes.c_int
    queue, pids, rss, root_rss = [root_pid], set(), 0, 0
    while queue:
        pid = queue.pop()
        if pid in pids:
            continue
        pids.add(pid)
        usage = RusageV0()
        if libproc.proc_pid_rusage(pid, 0, ctypes.byref(usage)) == 0:
            rss += usage.rss
            if pid == root_pid:
                root_rss = usage.rss
            counters[(pid, usage.start)] = (usage.user + usage.system) * seconds_per_tick
            capacity = 64
            while True:
                buffer = (ctypes.c_int * capacity)()
                count = list_children(pid, buffer, ctypes.sizeof(buffer))
                if count < capacity:
                    queue.extend(buffer[:max(0, count)])
                    break
                capacity *= 2
                if capacity > 1_048_576:
                    raise RuntimeError("unusually large process tree")
    return rss, len(pids), root_rss


def trial(libproc, native, rounds, seconds_per_tick):
    with tempfile.TemporaryDirectory(prefix="freehand-tree-") as tmp:
        scratch = Path(tmp)
        env = {"PATH": os.environ["PATH"], "HOME": tmp, "TMPDIR": tmp,
               "PI_CODING_AGENT_DIR": str(scratch / "profile"), "SUPERBASH_BIN": str(native)}
        with tempfile.TemporaryFile() as stdout, tempfile.TemporaryFile() as stderr:
            started_epoch = time.time_ns() / 1e6
            start = time.monotonic()
            proc = subprocess.Popen(["/usr/bin/sandbox-exec", "-p", "(version 1)(allow default)(deny network*)",
                                     shutil.which("node"), str(ROOT / "benchmark/freehand-process-tree.mjs"),
                                     tmp, str(rounds)], cwd=scratch, env=env, stdout=stdout, stderr=stderr)
            counters, samples, cpu_rates = {}, [], []
            # Record the sampled CPU lower bound at each actual sample time.
            # Cumulative per-PID values survive a process leaving the tree.
            previous_cpu_sample = None
            target = start
            try:
                while proc.poll() is None:
                    if time.monotonic() - start > 90:
                        raise TimeoutError("scripted replay exceeded 90 seconds")
                    mark = time.monotonic()
                    rss, count, root_rss = process_tree(proc.pid, libproc, counters, seconds_per_tick)
                    if rss:
                        samples.append((time.time_ns() / 1e6, mark - start, rss, count, root_rss))
                        total_cpu = sum(counters.values())
                        if previous_cpu_sample:
                            previous_mark, previous_total = previous_cpu_sample
                            cpu_rates.append(100 * max(0, total_cpu - previous_total) / (mark - previous_mark))
                        previous_cpu_sample = (mark, total_cpu)
                    target += 0.1
                    time.sleep(max(0, target - time.monotonic()))
            finally:
                if proc.poll() is None:
                    proc.kill()
                    proc.wait()
            elapsed = time.monotonic() - start
            stdout.seek(0)
            stderr.seek(0)
            if proc.returncode != 0:
                raise RuntimeError(stderr.read().decode(errors="replace")[-3000:])
            receipt = json.loads(stdout.read())
        assert receipt["rounds"] == rounds and receipt["checked"] == rounds and samples
        active = [rss for epoch, _, rss, _, _ in samples
                  if receipt["firstRequestAtMs"] <= epoch <= receipt["lastResultAtMs"]]
        assert active, "no process samples in the active tool loop"
        q = max(1, len(active) // 4)
        rss_byte_seconds = sum((a[2] + b[2]) / 2 * (b[1] - a[1])
                               for a, b in zip(samples, samples[1:]))
        rss_integral = rss_byte_seconds / 1e9
        rss_gib_seconds = rss_byte_seconds / 2**30
        assert cpu_rates, "too few samples to estimate peak CPU"
        root_cpu = max((value for (pid, _), value in counters.items() if pid == proc.pid), default=0)
        sampled = sum(counters.values())
        peak = max(samples, key=lambda sample: sample[2])
        return {"rounds": rounds, "validated_results": receipt["checked"],
                "raw_command_bytes": rounds * receipt["sourceBytesPerCall"],
                "model_visible_result_bytes": receipt["resultBytes"],
                "elapsed_s": round(elapsed, 3),
                "startup_s": round((receipt["firstRequestAtMs"] - started_epoch) / 1000, 3),
                "tool_loop_s": round((receipt["lastResultAtMs"] - receipt["firstRequestAtMs"]) / 1000, 3),
                "sampled_cpu_core_s_lower_bound": round(sampled, 3),
                "sampled_peak_cpu_pct_one_core": round(max(cpu_rates), 1),
                "sampled_rss_gib_s": round(rss_gib_seconds, 3),
                "sampled_raw_cu": round(sampled + rss_gib_seconds, 3),
                "root_cpu_core_s": round(root_cpu, 3),
                "root_rss_at_tree_peak_mib": round(peak[4] / 2**20, 1),
                "descendant_rss_at_tree_peak_mib": round((peak[2] - peak[4]) / 2**20, 1),
                "sampled_rss_gb_s": round(rss_integral, 3),
                "peak_rss_mib": round(max(s[2] for s in samples) / 2**20, 1),
                "active_first_quarter_rss_mib": round(statistics.median(active[:q]) / 2**20, 1),
                "active_last_quarter_rss_mib": round(statistics.median(active[-q:]) / 2**20, 1),
                "samples": len(samples), "active_samples": len(active),
                "observed_processes": len(counters), "peak_concurrent_processes": max(s[3] for s in samples)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rounds", type=int, default=100, choices=range(1, 501), metavar="1..500")
    parser.add_argument("--trials", type=int, default=3, choices=range(1, 6), metavar="1..5")
    opts = parser.parse_args()
    if platform.system() != "Darwin" or not shutil.which("node"):
        parser.error("requires macOS and Node on PATH")
    binary = Path(os.environ.get("SUPERBASH_BIN", ROOT / "bin/superbash")).resolve()
    if not os.access(binary, os.X_OK):
        parser.error("set SUPERBASH_BIN to the installed executable")
    libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
    libproc.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
    libproc.proc_pid_rusage.restype = ctypes.c_int
    seconds_per_tick = tick_seconds()
    results = [trial(libproc, binary, opts.rounds, seconds_per_tick) for _ in range(opts.trials)]
    medians = {key: round(statistics.median(row[key] for row in results), 3) for key in results[0]}
    print(json.dumps({"platform": platform.platform(), "logical_cpus": os.cpu_count(),
                      "node": subprocess.check_output(["node", "-v"], text=True).strip(),
                      "revision": subprocess.check_output(["git", "-C", ROOT, "rev-parse", "--short", "HEAD"], text=True).strip(),
                      "superbash_sha256": hashlib.sha256(binary.read_bytes()).hexdigest(),
                      "sampling_ms": 100, "cpu_tick_ns": round(seconds_per_tick * 1e9, 6), "trials": results, "median": medians}, indent=2))


if __name__ == "__main__":
    main()
