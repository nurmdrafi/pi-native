# Freehand Pi SymPy repair pilot

One GPT-6-Luna low provider attempt on sympy__sympy-18087, using Freehand Pi 1.10.0 on macOS. The source change was confined to sympy/simplify/trigsimp.py. The independent original verifier failed with 37 passes and 2 failures, matching the baseline. The repair therefore failed despite CLI exit 0.

Pi took 63.293 seconds, including sandbox startup and excluding grading. Usage was 128,902 total input tokens, 118,248 cached, 10,654 uncached, 0 cache writes and 1,695 output. The trace recorded 20 assistant turns and 19 Superbash calls, including 2 tool errors. Estimated cost was $0.00309538 at the configured rates. Actual billing was not measured.

Before the provider attempt, three launches stopped before session creation. The restricted PATH lacked Node, file-backed output caused a Node abort under sandbox-exec, and filesystem metadata restrictions blocked extension loading. Offline probes reproduced and resolved these startup issues. No provider attempt was retried.

The offline gate and runner tests passed 7/7. The clean upstream checkout was at the pinned commit. The evaluator applied the original test patch only in its separate checkout. No test or out-of-scope changes were detected. The structured receipt is adjacent to this report. Raw logs and the rejected patch are in the local benchmark archive. Temporary authentication was removed after each launch and was excluded from the evidence.

This single task cannot establish broad performance or cost savings.

## Offline follow-up: why the repair failed

The patch added an identity replacement (each match was returned unchanged)
before the existing transformation in `futrig`. It did not fix either behavior.
Running the two issue reproductions against the base and the rejected patch
returned the same simplified expressions in both checkouts. The `Factors`
reproduction demonstrates a lower-level failure that a `futrig`-only edit
cannot address. It does not, by itself, prove that one fix will address both.

The solver tried modern pytest after the edit and hit a collection error
(`py.test` is unavailable). The same public trigonometry test file ran via
`python bin/test sympy/simplify/tests/test_trigsimp.py` using the pilot Python
environment: 26 passed and one expected failure. Those public tests did not
exercise the two failing behaviors. The solver correctly reported the patch
unfinished; the independent grader rejected it despite exit status zero.
Several tool previews were clipped, but the saved trace does not show that
truncation caused the incorrect patch.

For the next matched repair trial, preflight the checkout's documented public
test command, then supply only that verified command as task metadata. Require
a minimal issue reproduction before and after editing; keep grading tests
sealed. Judge correctness first, then turns, uncached input, and wall time.
No live model call or change to default harness behavior was made in this audit.
