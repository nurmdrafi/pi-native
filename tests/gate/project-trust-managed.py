#!/usr/bin/env python3
"""Offline startup matrix for the managed Pi host (Node 24, POSIX PTY).

Run from the checkout: python3 tests/gate/project-trust-managed.py
Only the shipped trust setting is copied. No prompts are sent to a model.
"""
import errno
import fcntl
import json
import os
from pathlib import Path
import pty
import select
import struct
import subprocess
import tempfile
import termios
import time

ROOT = Path(__file__).resolve().parents[2]
DIALOG = b"Trust project folder?"


def tui(args, cwd, env, decision=None):
    master, slave = pty.openpty()
    try:
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 32, 120, 0, 0))
        with subprocess.Popen(args, cwd=cwd, env={**env, "PI_STARTUP_BENCHMARK": "1"},
                              stdin=slave, stdout=slave, stderr=slave) as proc:
            os.close(slave)
            slave = None
            output = bytearray()
            sent = False
            deadline = time.monotonic() + 15
            try:
                while time.monotonic() < deadline:
                    if not select.select([master], [], [], 0.2)[0]:
                        continue
                    try:
                        chunk = os.read(master, 65536)
                    except OSError as error:
                        if error.errno != errno.EIO:
                            raise
                        break
                    if not chunk:
                        break
                    output.extend(chunk)
                    if DIALOG in output and not sent:
                        assert decision is not None, ("unexpected trust dialog", cwd)
                        os.write(master, decision)
                        sent = True
                assert proc.wait(timeout=2) == 0, output.decode(errors="replace")
                assert sent == (decision is not None), output.decode(errors="replace")
            finally:
                if proc.poll() is None:
                    proc.kill()
    finally:
        os.close(master)
        if slave is not None:
            os.close(slave)


def main(scratch):
    agent = scratch / "agent"
    agent.mkdir()
    shipped = json.loads((ROOT / "settings.json").read_text())["defaultProjectTrust"]
    settings = agent / "settings.json"
    settings.write_text(json.dumps({"defaultProjectTrust": shipped}))
    env = {"HOME": str(scratch), "PATH": os.environ["PATH"], "TERM": "xterm-256color"}
    args = [str(ROOT / "bin/pi"), "--agent-dir", str(agent), "--offline", "--no-mcp", "--no-session"]
    version = subprocess.check_output(args + ["--version"], cwd=scratch, env=env, text=True).strip()
    print(f"Managed Pi {version}; shipped default {shipped}", flush=True)

    def project(name, marked=True):
        cwd = scratch / name
        cwd.mkdir()
        if marked:
            directory = cwd / ".pi" / "extensions"
            directory.mkdir(parents=True)
            (directory / "marker.ts").write_text(
                'import { appendFileSync } from "node:fs";\n'
                'export default () => appendFileSync("marker", "loaded\\n");\n'
            )
        return cwd

    def rpc(cwd, *flags):
        result = subprocess.run(args + ["--mode", "rpc", *flags], cwd=cwd, env=env,
                                input=b'{"type":"get_state"}\n', capture_output=True,
                                check=True, timeout=15)
        responses = [json.loads(line) for line in result.stdout.splitlines()]
        assert any(r.get("command") == "get_state" and r.get("success") for r in responses), result
        assert not any(r.get("type") == "extension_ui_request" for r in responses), result

    def count(cwd, expected):
        marker = cwd / "marker"
        actual = marker.read_text().splitlines() if marker.exists() else []
        assert actual == ["loaded"] * expected, (cwd.name, expected, actual)
        print(f"{cwd.name}: {len(actual)} cumulative marker loads", flush=True)

    fresh = project("fresh")
    rpc(fresh)
    count(fresh, 0)
    rpc(fresh, "--approve")
    count(fresh, 1)
    rpc(fresh, "--no-approve")
    count(fresh, 1)
    assert not (agent / "trust.json").exists(), "overrides must not persist"

    allow, deny = project("remember-allow"), project("remember-deny")
    tui(args, allow, env, b"\r")
    count(allow, 1)
    tui(args, deny, env, b"jjj\r")
    count(deny, 0)
    trust = agent / "trust.json"
    remembered = {str(allow): True, str(deny): False}
    assert json.loads(trust.read_text()) == remembered
    for cwd, expected in [(allow, 3), (deny, 0)]:
        tui(args, cwd, env)
        rpc(cwd)
        count(cwd, expected)
    rpc(deny, "--approve")
    count(deny, 1)
    rpc(allow, "--no-approve")
    count(allow, 3)
    assert json.loads(trust.read_text()) == remembered
    tui(args, project("ordinary", marked=False), env)
    print("ordinary: no trust dialog", flush=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pi-trust-") as directory:
        main(Path(directory).resolve())
