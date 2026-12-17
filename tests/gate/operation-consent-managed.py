#!/usr/bin/env python3
"""Managed Pi TUI consent and dispatch test; Node 24 on PATH, no network."""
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
TITLE = b"Allow this destructive invocation?"


def run(root, cancel):
    root.mkdir()
    home, agent, cwd = [root / name for name in ("home", "agent", "project")]
    for directory in (home, agent, cwd, home / ".ssh"):
        directory.mkdir()
    paths = [home / ".ssh" / name for name in ("first", "second")]
    env = {"HOME": str(home), "PATH": os.environ["PATH"], "TERM": "xterm-256color",
           "PGATE_NATIVE_WRITE_FIRST": "off"}
    args = [str(ROOT / "bin/pi"), "--agent-dir", str(agent), "--offline", "--no-session", "--no-mcp",
            "-e", str(ROOT / "extensions/permission-gate/index.ts"),
            "-e", str(ROOT / "tests/gate/harness/consent-local-provider.ts"),
            "--tools", "write", "--model", "consent-fixture/local", "fixture"]
    master, slave = pty.openpty()
    try:
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 42, 160, 0, 0))
        with subprocess.Popen(args, cwd=cwd, env=env, stdin=slave, stdout=slave, stderr=slave) as proc:
            os.close(slave)
            slave = None
            output = bytearray()
            start = 0
            asks = 0
            deadline = time.monotonic() + 20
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
                    frame = output[start:]
                    if asks >= 2 or TITLE not in frame:
                        continue
                    if (b"Known targets:" not in frame or bytes(paths[asks]) not in frame
                            or (b"fixture-first-content" if asks == 0 else b"fixture-second-content") not in frame):
                        continue
                    if asks == 1 and not cancel:
                        # A sibling dialog is pending after the first was approved.
                        # Make its previously missing target appear before dispatch.
                        assert not paths[0].exists()
                        paths[0].write_text("external change\n")
                    asks += 1
                    start = len(output)
                    os.write(master, b"\x1b" if cancel else b"y")
                assert proc.wait(timeout=2) == 0, output.decode(errors="replace")
                assert asks == 2, output.decode(errors="replace")
            finally:
                if proc.poll() is None:
                    proc.kill()
    finally:
        os.close(master)
        if slave is not None:
            os.close(slave)
    rows = [json.loads(line) for line in (cwd / "outcomes.jsonl").read_text().splitlines()]
    assert len(rows) == 2, rows
    if cancel:
        assert not any(path.exists() for path in paths), rows
        assert all(row["error"] and "not approved" in str(row["content"]) for row in rows), rows
    else:
        assert paths[0].read_text() == "external change\n", rows
        assert paths[1].read_text() == "fixture-second-content\n", rows
        assert any(row["error"] and "reviewed invocation or target changed" in str(row["content"]) for row in rows), rows
    print(f"{root.name}: two complete previews; " + ("neither write dispatched" if cancel else "stale first write refused, second landed"))


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pi-consent-") as directory:
        scratch = Path(directory).resolve()
        run(scratch / "cancel", cancel=True)
        run(scratch / "batch-drift", cancel=False)
