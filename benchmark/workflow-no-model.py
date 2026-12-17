#!/usr/bin/env python3
"""Smoke-test the real Pi TUI with no credential environment or network (macOS)."""
import errno
import fcntl
import json
import os
from pathlib import Path
import pty
import select
import struct
import subprocess
import sys
import tempfile
import termios
import time
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]

def expect(master, needle, timeout=8):
    output = bytearray()
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if not select.select([master], [], [], 0.1)[0]:
            continue
        try:
            data = os.read(master, 65536)
        except OSError as error:
            if error.errno != errno.EIO:
                raise
            break
        if not data:
            break
        output.extend(data)
        if needle in output:
            return
    raise AssertionError("TUI did not display: " + needle.decode())

def main(node, cli):
    with tempfile.TemporaryDirectory(prefix="pi-workflow-tui-", dir="/private/tmp") as scratch:
        root = Path(scratch)
        home, project = root / "home", root / "project"
        project.mkdir()
        (home / ".pi/agent/sessions").mkdir(parents=True)
        backlog = home / "config/.cache/harness-watch/tasks.ndjson"
        backlog.parent.mkdir(parents=True)
        backlog.write_text('{"key":"fixture","class":"rule-gap","status":"open"}\n')
        skill = project / "skills/fixture-skill/SKILL.md"
        skill.parent.mkdir(parents=True)
        skill.write_text("---\nname: fixture-skill\ndescription: Use when testing a local skill through the actual workflow terminal.\n---\n")
        patch_file = project / "file with spaces.txt"
        patch_file.write_text("original fixture line\n")
        git = lambda *args: subprocess.run(["/usr/bin/git", *args], cwd=project, check=True)
        git("init", "-q")
        git("add", "--", ".")
        git("-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c",
            "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false",
            "commit", "-qm", "chore: fixture")
        patch_file.write_text("changed fixture line\n")
        session = root / "fixture.jsonl"
        ts = datetime.now(timezone.utc).isoformat()
        seed = [
            {"type": "session", "version": 3, "id": "workflow-smoke", "cwd": str(project), "timestamp": ts},
            {"type": "message", "id": "a1b2c3d4", "parentId": None, "timestamp": ts,
             "message": {"role": "user", "content": "Fixture entry, not submitted to a model", "timestamp": 1}},
        ]
        session.write_text("".join(json.dumps(entry) + "\n" for entry in seed))
        master, slave = pty.openpty()
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 132, 0, 0))
        env = dict(HOME=str(home), TMPDIR=str(root), PATH="/usr/bin:/bin", TERM="xterm-256color",
                   PI_OFFLINE="1", PI_SKIP_VERSION_CHECK="1", PI_CODING_AGENT_DIR=str(home / "config"))
        proc = subprocess.Popen(["/usr/bin/sandbox-exec", "-p", "(version 1)(allow default)(deny network*)",
            node, cli, "--no-extensions", "--no-skills", "--no-tools", "--session", str(session),
            "-e", str(ROOT / "extensions/operator-ui/index.ts")], cwd=project, env=env,
            stdin=slave, stdout=slave, stderr=slave)
        os.close(slave)
        try:
            expect(master, b"No models available")
            checks = [
                (b"/workflow review summary", b"1 changed paths"),
                (b"/workflow review patch unstaged file with spaces.txt", b"+changed fixture line"),
                (b"/workflow check skill fixture-skill", b"fixture-skill: PASS"),
                (b"/workflow watch backlog", b"1 open task(s)"),
                (b"How many files have changed?", b"1 changed paths"),
                (b"Validate local skill fixture-skill", b"fixture-skill: PASS"),
                (b"/workflow check prompts", b"prompt-audit: 0 new"),
                (b"/workflow audit usage 1", b"0 recorded assistant turn(s)"),
                (b"Check staged portability", b"PASS staged portability"),
                (b"Check the pi-native instruction links", b"Instruction links PASS"),
                (b"Show token usage for this session", b"Total: 0 model calls"),
            ]
            for command, expected in checks:
                os.write(master, command + b"\r")
                expect(master, expected)
            entries = [json.loads(line) for line in session.read_text().splitlines()]
            assert [row for row in entries if row["type"] == "message"] == seed[1:]
            reports = [row for row in entries if row.get("customType") == "pi-native-local-workflow"]
            assert len(reports) == len(checks), (len(reports), len(checks))
            automatic_titles = [row["data"]["title"] for row in reports[4:6]]
            assert automatic_titles == ["Result", "Result"], automatic_titles
            assert [row["data"]["title"] for row in reports[-3:]] == ["Result"] * 3
            print(json.dumps({"workflows": len(checks), "localReports": len(reports),
                              "newUserPrompts": 0, "modelTurns": 0, "providerTokens": 0}))
        finally:
            if proc.poll() is None:
                proc.kill()
            proc.wait(timeout=5)
            os.close(master)

if __name__ == "__main__":
    if sys.platform != "darwin" or len(sys.argv) != 3:
        raise SystemExit("Usage (macOS): python3 benchmark/workflow-no-model.py NODE PI_CLI")
    main(*(str(Path(arg).resolve(strict=True)) for arg in sys.argv[1:]))
