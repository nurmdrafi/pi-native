# Freehand Pi SymPy repair pilot

One GPT-6-Luna low provider attempt on sympy__sympy-18087, using Freehand Pi 1.10.0 on macOS. The source change was confined to sympy/simplify/trigsimp.py. The independent original verifier failed with 37 passes and 2 failures, matching the baseline. The repair therefore failed despite CLI exit 0.

Pi took 63.293 seconds, including sandbox startup and excluding grading. Usage was 128,902 total input tokens, 118,248 cached, 10,654 uncached, 0 cache writes and 1,695 output. The trace recorded 20 assistant turns and 19 Superbash calls, including 2 tool errors. Estimated cost was $0.00309538 at the configured rates. Actual billing was not measured.

Before the provider attempt, three launches stopped before session creation. The restricted PATH lacked Node, file-backed output caused a Node abort under sandbox-exec, and filesystem metadata restrictions blocked extension loading. Offline probes reproduced and resolved these startup issues. No provider attempt was retried.

The offline gate and runner tests passed 7/7. The clean upstream checkout was at the pinned commit. The evaluator applied the original test patch only in its separate checkout. No test or out-of-scope changes were detected. The structured receipt is adjacent to this report. Raw logs and the rejected patch are in the local benchmark archive. Temporary authentication was removed after each launch and was excluded from the evidence.

This single task cannot establish broad performance or cost savings.
