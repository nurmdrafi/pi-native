"""Benchmark-only Freehand shell backend adapter. Uses the installed Freehand CLI."""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

from freehand import cli
from freehand.runtime import agent as runtime


def tool_pibash(self, args, k):
    gate = self.tools_gate
    while gate is not None and not gate.wait(0.2):
        self._check_cancel()
    command = str(args.get("command") or "")
    timeout = int(args.get("timeout_s") or self.cfg.get("bash_timeout_s") or 120)
    if not 1 <= timeout <= 86400:
        return "bash: invalid timeout; command was not run"
    if self.pre_bash_hook:
        blocked = self.pre_bash_hook(command)
        if blocked:
            return f"bash: blocked by hook: {blocked}"
    cwd = self.cfg.get("workdir") or "/app"
    env = runtime._shellenv.filter_env(dict(os.environ), self.cfg.get("shell_environment_policy"))
    env["FREEHAND_SESSION"] = str(self.h)
    start = time.monotonic()
    # Native pibash owns the timeout and child process group.
    proc = subprocess.run([os.environ["BENCH_PIBASH"], "--cwd", cwd, "--timeout", str(timeout),
                           "--command", command], capture_output=True, text=True, env=env, timeout=timeout + 15)
    with open(os.environ["BENCH_BRIDGE_RECEIPT"], "a", encoding="utf-8") as receipt:
        receipt.write(json.dumps({"exit": proc.returncode}) + "\n")
    data = json.loads(proc.stdout)
    if not data.get("ok"):
        return "bash: " + str(data.get("error", {}).get("message", "native execution failed"))
    text = data.get("text", "")
    code = data.get("exit_code", 1)
    output = self.out_path(k)
    output.write_text(f"$ {command}\n{text}", encoding="utf-8")
    self.meta["bash_calls"] += 1
    self.journal("tool_result", tool="bash", exit_code=code, killed=False,
                 duration_s=round(time.monotonic() - start, 1), chars=len(text), output=str(output))
    return (text.rstrip("\n") + "\n" if text.strip() else "") + f"[exit {code}, {time.monotonic() - start:.1f}s]"


runtime.Agent.tool_bash = tool_pibash
sys.exit(cli.main())
