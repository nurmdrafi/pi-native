# Local Harbor pilot

Pin Harbor to 0.29.0 and start Docker Desktop. From the repository root:

```sh
HARBOR_TELEMETRY=0 harbor run -p benchmark/harbor/pi-native-smoke -a nop --env docker --n-concurrent 1 --jobs-dir /tmp/pi-native-harbor-jobs
```

Expect one completed trial, zero exceptions and reward 1. The task has no runtime network and uses no agent model. Check the job result; the CLI can exit successfully even when a trial raises an exception.

This verifies Harbor, Docker and the verifier, not Pi performance. Next: use the built-in Pi adapter with the freehand profile and a Linux Superbash build. Replay quiet edit-and-verify, noisy failure (bugfix/t6), and bounded concurrency (feature/t5) without model calls. Keep raw results local and do not compare Linux timings to the saved macOS baseline.
