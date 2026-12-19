import ctypes
import platform
import resource
import runpy
import subprocess
import sys
import unittest
from pathlib import Path


@unittest.skipUnless(platform.system() == "Darwin", "requires macOS libproc")
class ProcessTreeSamplingTest(unittest.TestCase):
    def test_includes_child_without_spawning_sampler_processes(self):
        helpers = runpy.run_path(str(Path(__file__).resolve().parents[2] / "benchmark/freehand-process-tree.py"))
        libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
        libproc.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
        libproc.proc_pid_rusage.restype = ctypes.c_int
        script = (
            "import subprocess,sys; "
            "child=subprocess.Popen([sys.executable,'-c','import time; time.sleep(10)']); "
            "print('ready',flush=True); sys.stdin.read(1); child.terminate(); child.wait()"
        )
        with subprocess.Popen([sys.executable, "-c", script], stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, text=True) as root:
            try:
                self.assertEqual(root.stdout.readline().strip(), "ready")
                before = resource.getrusage(resource.RUSAGE_CHILDREN)
                counters = {}
                rss, count, root_rss = helpers["process_tree"](
                    root.pid, libproc, counters, helpers["tick_seconds"]())
                after = resource.getrusage(resource.RUSAGE_CHILDREN)
                self.assertGreaterEqual(count, 2)
                self.assertGreater(rss, root_rss)
                self.assertGreaterEqual(len(counters), 2)
                self.assertEqual((before.ru_utime, before.ru_stime), (after.ru_utime, after.ru_stime))
            finally:
                root.communicate("x", timeout=5)


if __name__ == "__main__":
    unittest.main()
